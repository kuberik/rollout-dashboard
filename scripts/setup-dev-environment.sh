#!/bin/bash
set -e
set -x

SCRIPT_DIR=$(dirname "$0")
# Flux release installed on the dev cluster.
FLUX_VERSION=${FLUX_VERSION:-v2.10.1}
# Tracing is paused wherever the token is expanded, so it never lands in a set -x log.
{ set +x; } 2>/dev/null
GITHUB_TOKEN=${GITHUB_TOKEN:-$(gh auth token)}
set -x

# GitHub App credentials come from rollout-dashboard/.env (gitignored) so a cluster
# reset keeps the GitHub login without exporting them by hand. The .env held the
# secret for two months while the script only ever looked at the environment, and
# printed "skipping github-app-credentials" every run. Exported vars still win;
# tracing is paused so the secret never lands in the set -x log.
_env_id="${GITHUB_APP_CLIENT_ID:-}"; _env_secret="${GITHUB_APP_CLIENT_SECRET:-}"
if [ -f "${SCRIPT_DIR}/../.env" ]; then
  set +x; set -a; . "${SCRIPT_DIR}/../.env"; set +a; set -x
fi
[ -n "$_env_id" ] && GITHUB_APP_CLIENT_ID="$_env_id"
[ -n "$_env_secret" ] && GITHUB_APP_CLIENT_SECRET="$_env_secret"

# Parameters (defaults match the original single-cluster setup):
#   CLUSTER_NAME       — kind cluster name (default: rollout-dev)
#   HOSTNAME_PREFIX    — subdomain prefix for the dashboard (default: kuberik)
#                         e.g. "kuberik" → kuberik.<HOST_IP>.nip.io
#                              "kuberik-spoke" → kuberik-spoke.<HOST_IP>.nip.io
#   CLUSTER_DISPLAY    — short name shown in multi-cluster UI (default: HOSTNAME_PREFIX)
#   APP_ENVS           — space-separated list of app environments to deploy
#                         (default: "dev prod staging")
CLUSTER_NAME="${CLUSTER_NAME:-rollout-dev}"
HOSTNAME_PREFIX="${HOSTNAME_PREFIX:-kuberik}"
CLUSTER_DISPLAY="${CLUSTER_DISPLAY:-${HOSTNAME_PREFIX}}"
APP_ENVS="${APP_ENVS:-dev prod staging}"

# Check if Kind cluster exists, if not run the setup script
if ! kind get clusters | grep -q "^${CLUSTER_NAME}$"; then
    "${SCRIPT_DIR}/setup-kind-cluster.sh"
fi

# Switch kubectl context to this cluster (idempotent)
kubectl config use-context "kind-${CLUSTER_NAME}"

# Apply Flux
kubectl apply -f "https://github.com/fluxcd/flux2/releases/download/${FLUX_VERSION}/install.yaml"

# Add Helm repositories
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

# Install OpenKruise Rollout from the Kuberik fork (kuberik/rollouts), pinned in
# scripts/kruise-rollout/kustomization.yaml. Server-side: the CRDs exceed the
# client-side annotation limit; --force-conflicts takes over clusters set up
# with the old helm template. Its default feature gate is AdvancedDeployment=true.
kubectl apply --server-side --force-conflicts -k "${SCRIPT_DIR}/kruise-rollout"

# Install kube-prometheus-stack
kubectl create ns monitoring -o yaml --dry-run=client | kubectl apply -f -
helm upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  --namespace monitoring \
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false \
  --set prometheus.prometheusSpec.podMonitorSelectorNilUsesHelmValues=false \
  --set prometheus.prometheusSpec.ruleSelectorNilUsesHelmValues=false \
  --wait

# Install metrics-server (`kubectl top`, HPA). Kind's kubelet serving certs
# aren't signed for metrics-server's default TLS verification, so it needs
# the kind-recommended --kubelet-insecure-tls patch. `kubectl apply` is
# idempotent; the args patch is only applied if the flag isn't already
# present so re-running this script doesn't pile up duplicate args.
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
if ! kubectl get deployment metrics-server -n kube-system -o jsonpath='{.spec.template.spec.containers[0].args}' | grep -q -- '--kubelet-insecure-tls'; then
  kubectl patch deployment metrics-server -n kube-system --type=json \
    -p='[{"op": "add", "path": "/spec/template/spec/containers/0/args/-", "value": "--kubelet-insecure-tls"}]'
fi
kubectl wait --for=condition=Available --timeout=300s deployment/metrics-server -n kube-system

kubectl create ns envoy-gateway-system -o yaml --dry-run=client | kubectl apply -f -
kubectl apply --server-side --force-conflicts -f https://github.com/envoyproxy/gateway/releases/download/v1.6.0/install.yaml
kubectl wait --for=condition=Available --timeout=300s deployment/envoy-gateway -n envoy-gateway-system

kubectl create ns cert-manager -o yaml --dry-run=client | kubectl apply -f -
helm template cert-manager oci://quay.io/jetstack/charts/cert-manager --namespace cert-manager \
  --set config.apiVersion="controller.config.cert-manager.io/v1alpha1" \
  --set config.kind="ControllerConfiguration" \
  --set installCRDs="true" \
  --set config.enableGatewayAPI=true | kubectl apply -f -

kubectl wait --for=condition=Available --timeout=300s deployment/cert-manager-webhook -n cert-manager

helm template trust-manager oci://quay.io/jetstack/charts/trust-manager \
  --namespace cert-manager | kubectl apply -f -

kubectl wait --for=condition=Available --timeout=300s deployment/trust-manager -n cert-manager

# trust-manager reports Available before its validating webhook serves, so the
# first Bundle apply can fail with "connection refused". Retry for up to 2 min.
CUSTOM_CA_BUNDLE=$(cat <<EOF
apiVersion: trust.cert-manager.io/v1alpha1
kind: Bundle
metadata:
  name: custom-ca  # The bundle name will also be used for the target
spec:
  sources:
  - useDefaultCAs: true
  - configMap:
      name: "dex-ca-cert"
      key: "ca.crt"
  target:
    configMap:
      key: "ca-certificates.crt"
EOF
)
for attempt in $(seq 1 24); do
  if printf '%s\n' "${CUSTOM_CA_BUNDLE}" | kubectl apply -f -; then break; fi
  if [ "${attempt}" = 24 ]; then echo "trust-manager webhook never became ready" >&2; exit 1; fi
  sleep 5
done

# Apply rollout CRDs
kubectl apply -f https://raw.githubusercontent.com/DataDog/datadog-operator/refs/heads/main/config/crd/bases/v1/datadoghq.com_datadogmonitors.yaml

# Controllers are deployed from sibling checkouts. KUBERIK_SRC_DIR defaults to
# the directory that holds this repo; set it when running from a worktree that
# lives elsewhere. A missing checkout used to be skipped silently, leaving a
# cluster without that controller.
KUBERIK_SRC_DIR="${KUBERIK_SRC_DIR:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
for repo in rollout-controller environment-controller openkruise-controller prometheus-controller; do
  if [ -d "$KUBERIK_SRC_DIR/$repo" ]; then
    (cd "$KUBERIK_SRC_DIR/$repo" && KIND_CLUSTER_NAME="${CLUSTER_NAME}" KIND_CLUSTER="${CLUSTER_NAME}" make dev-deploy)
  else
    echo "ERROR: $KUBERIK_SRC_DIR/$repo not found; set KUBERIK_SRC_DIR to the directory holding the kuberik checkouts" >&2
    exit 1
  fi
done

# A github-backend reconcile makes dozens of GitHub API calls and takes 2-20s,
# so with the default 4 workers a release of every example queues the others
# (an s3 Environment waited 6s to report its bake). The calls wait on the
# network: run 16 at once.
ENVC_WORKERS="--max-concurrent-reconciles=16"
if ! kubectl -n kuberik-system get deploy environment-controller -o jsonpath='{.spec.template.spec.containers[0].args}' | grep -q -- "${ENVC_WORKERS}"; then
  kubectl -n kuberik-system patch deploy environment-controller --type=json \
    -p "[{\"op\":\"add\",\"path\":\"/spec/template/spec/containers/0/args/-\",\"value\":\"${ENVC_WORKERS}\"}]"
fi

# release-controller: the one release path. Every example Rollout names a
# ReleaseSource via spec.releaseSourceRef, so the controller and its CRD must be
# in the cluster BEFORE the example manifests are applied below. It has no
# `make dev-deploy`; hack/deploy-kind.sh does ko resolve + kubectl --context
# (idempotent) and --readers adds the ClusterRoleBindings that let the
# dashboard, rollout-controller and environment-controller service accounts
# read release slices. Uses its own leader-election lease.
if [ ! -d "$KUBERIK_SRC_DIR/release-controller" ]; then
  echo "ERROR: $KUBERIK_SRC_DIR/release-controller not found; set KUBERIK_SRC_DIR to the directory holding the kuberik checkouts" >&2
  exit 1
fi
kubectl create ns kuberik-system -o yaml --dry-run=client | kubectl apply -f -
KUSTOMIZE="$(command -v kustomize)" \
  "$KUBERIK_SRC_DIR/release-controller/hack/deploy-kind.sh" "${CLUSTER_NAME}" "kind-${CLUSTER_NAME}" --readers
kubectl wait --for=condition=Established crd/releasesources.kuberik.com --timeout=60s

# Frontend is served by the vite dev server, not the in-cluster pod.
# Skip the npm build — the dashboard pod only needs to serve /api in dev.
# Ensure kodata exists so ko doesn't complain about a missing directory.
mkdir -p kodata

kubectl create ns kuberik-system -o yaml --dry-run=client | kubectl apply -f -

HOST_IP=$(ip route get 8.8.8.8 | awk '{print $7}')
DASHBOARD_HOSTNAME="${HOSTNAME_PREFIX}.${HOST_IP}.nip.io"

# Cluster identity ConfigMap consumed by the dashboard via configMapKeyRef (optional).
# Provides CLUSTER_NAME, DASHBOARD_URL and (on spokes) HUB_URL env vars for the
# multi-cluster UI, self-exclusion, and frontend redirection.
# INSECURE_SKIP_TLS_VERIFY is dev-only — bypass cert checks between kind clusters.
cm_args=(
  --from-literal=name="${CLUSTER_DISPLAY}"
  --from-literal=url="https://${DASHBOARD_HOSTNAME}"
  --from-literal=insecureSkipTLSVerify="${INSECURE_SKIP_TLS_VERIFY:-false}"
)
if [ -n "${HUB_URL:-}" ]; then
  cm_args+=(--from-literal=hubUrl="${HUB_URL}")
fi
kubectl -n kuberik-system create configmap kuberik-cluster-info "${cm_args[@]}" \
  -o yaml --dry-run=client | kubectl apply -f -

# GitHub App user-authorization credentials (see pkg/githubapp) for the commit
# changelist features, which fetch on behalf of the viewing user. Optional —
# pass GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET as env vars to enable;
# skipped otherwise, and the dashboard runs fine without it (those features just
# report "not configured"). The GitHub App also needs one Callback URL registered
# — only for the hub (the host the browser loads the UI from); spokes never run
# the OAuth login flow (they redirect the browser to HUB_URL, and the hub proxies
# their /api calls with the user's cookie forwarded), so they need no callback:
#   https://<hub-host>/api/auth/github/callback
if [ -n "${GITHUB_APP_CLIENT_ID:-}" ] && [ -n "${GITHUB_APP_CLIENT_SECRET:-}" ]; then
  # Tracing off: the client secret is expanded on the command line.
  { set +x; } 2>/dev/null
  echo "+ creating github-app-credentials"
  kubectl -n kuberik-system create secret generic github-app-credentials \
    --from-literal=clientId="${GITHUB_APP_CLIENT_ID}" \
    --from-literal=clientSecret="${GITHUB_APP_CLIENT_SECRET}" \
    -o yaml --dry-run=client | kubectl apply -f -
  set -x
else
  echo "GITHUB_APP_CLIENT_ID/GITHUB_APP_CLIENT_SECRET not set — skipping github-app-credentials Secret (commit changelist features will be disabled)"
fi

kustomize build deploy/dev | KIND_CLUSTER_NAME="${CLUSTER_NAME}" KO_DOCKER_REPO=kind.local ko apply -f -

echo "Warning: GatewayClass 'eg' not found. Creating it explicitly..."
cat <<EOF | kubectl apply -f -
apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: eg
spec:
  controllerName: gateway.envoyproxy.io/gatewayclass-controller
  parametersRef:
    group: gateway.envoyproxy.io
    kind: EnvoyProxy
    name: default-envoy-proxy
    namespace: envoy-gateway-system
---
apiVersion: gateway.envoyproxy.io/v1alpha1
kind: EnvoyProxy
metadata:
  name: default-envoy-proxy
  namespace: envoy-gateway-system
spec:
  provider:
    type: Kubernetes
    kubernetes:
      envoyService:
        type: NodePort
        patch:
          type: StrategicMerge
          value:
            spec:
              ports:
                - name: https-443
                  port: 443
                  protocol: TCP
                  nodePort: 30951
      envoyDeployment:
        patch:
          type: StrategicMerge
          value:
            spec:
              template:
                spec:
                  containers:
                  - name: envoy
                    volumeMounts:
                    - name: custom-ca
                      mountPath: /etc/ssl/certs/ca-certificates.crt # Overrides system bundle
                      subPath: ca-certificates.crt
                  volumes:
                  - name: custom-ca
                    configMap:
                      name: custom-ca
  telemetry:
    accessLog:
      disable: false
  # Note: For SSE timeout configuration, we rely on HTTPRoute timeouts
  # and annotations. The merge field can be used for advanced Envoy config
  # but requires careful structure matching Envoy's xDS API.
EOF

# Create shared Gateway (accepts *.${HOST_IP}.nip.io, open to all namespaces)
# kuberik dashboard → kuberik.${HOST_IP}.nip.io
# demo app         → demo.${HOST_IP}.nip.io
cat <<EOF | kubectl apply -f -
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: self-signed
spec:
  selfSigned: {}
---
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: rollout-dashboard-gateway
  namespace: kuberik-system
  annotations:
    cert-manager.io/cluster-issuer: self-signed
spec:
  gatewayClassName: eg
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      hostname: "*.${HOST_IP}.nip.io"
      tls:
        mode: Terminate
        certificateRefs:
          - name: rollout-dashboard-tls
      allowedRoutes:
        namespaces:
          from: All
    - name: http
      protocol: HTTP
      port: 80
      hostname: "*.${HOST_IP}.nip.io"
      allowedRoutes:
        namespaces:
          from: All
EOF

# Create HTTPRoute for rollout-dashboard (accessible at kuberik.${HOST_IP}.nip.io)
cat <<EOF | kubectl apply -f -
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: rollout-dashboard
  namespace: kuberik-system
  annotations:
    gateway.envoyproxy.io/response-buffering: "false"
spec:
  parentRefs:
    - name: rollout-dashboard-gateway
      namespace: kuberik-system
  hostnames:
    - ${DASHBOARD_HOSTNAME}
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /
      timeouts:
        backendRequest: 0s
      backendRefs:
        - name: rollout-dashboard
          port: 80
EOF

# The argument is a release count, not an environment — it used to be "${env}",
# which is not set until the loop below, so it always fell back to the default.
# Every iteration publishes a fresh release of each example, so re-running this
# script (or build-and-push.sh directly) keeps producing new versions to roll.
KIND_CLUSTER_NAME="${CLUSTER_NAME}" "${SCRIPT_DIR}"/build-and-push.sh 3
# Second source repo (kuberik-testing-second, example/hello-second) so the
# Revisions page has more than one repo to group by. 4 iterations = 4 distinct
# git SHAs published as builds, newest last.
KIND_CLUSTER_NAME="${CLUSTER_NAME}" "${SCRIPT_DIR}"/build-and-push.sh 4 kuberik-testing-second
GITHUB_USER=$(gh api user --jq .login | tr '[:upper:]' '[:lower:]')
SCRIPT_DIR=$(dirname "$0")
# hello-s3 uses the environment-controller's s3 backend (LocalStack, see
# setup-localstack.sh); only where the controller serves EnvironmentStore.
S3_APPS=""
if kubectl get crd environmentstores.environments.kuberik.com >/dev/null 2>&1; then
  S3_APPS="hello-s3"
fi
for env in ${APP_ENVS}; do
  for app in hello-world hello-multi hello-dep hello-second ${S3_APPS}; do
    # kustomize build "example/${app}/app/deployments/${env}" | kubectl apply -f -
    # An overlay may produce several namespaces (e.g. prod sites: ${app}-prod-eu-west,
    # ...), so take the namespaces from what was actually applied instead of
    # assuming ${app}-${env}.
    applied=$(kustomize build "example/${app}/cd/deployments/${env}" | kubectl apply -o name -f -)
    for ns in $(printf '%s\n' "${applied}" | sed -n 's#^namespace/##p'); do
      { set +x; } 2>/dev/null
      echo "+ creating github-token and github-registry-credentials in ${ns}"
      kubectl -n "${ns}" create secret generic github-token --from-literal=token=${GITHUB_TOKEN} -o yaml --dry-run=client | kubectl apply -f -
      kubectl -n "${ns}" create secret docker-registry github-registry-credentials --docker-server=ghcr.io --docker-username=${GITHUB_USER} --docker-password=${GITHUB_TOKEN} -o yaml --dry-run=client | kubectl apply -f -
      set -x
      # Bind the imagePullSecret to the namespace's default ServiceAccount so every
      # pod in the namespace can pull from ghcr without per-deployment plumbing.
      # Rollouts often promote images that weren't kind-loaded (newer tags published
      # to ghcr by previous runs), and ghcr private packages 401 on anonymous pull.
      kubectl -n "${ns}" patch serviceaccount default \
        -p '{"imagePullSecrets":[{"name":"github-registry-credentials"}]}'
    done
  done
done

# Install the cluster-level auth gate (oauth2-proxy in auth-system).
# Dashboard-agnostic — any HTTPRoute can opt in by creating its own SecurityPolicy.
HOSTNAME_PREFIX="${HOSTNAME_PREFIX}" \
  "${SCRIPT_DIR}/setup-cluster-auth.sh"

# Opt the dashboard into the shared auth gate.
# The SecurityPolicy lives in kuberik-system (same as the HTTPRoute it targets)
# and references the shared oauth2-proxy across namespaces via the ReferenceGrant
# that setup-cluster-auth.sh installed in auth-system.
cat <<EOF | kubectl apply -f -
apiVersion: gateway.envoyproxy.io/v1alpha1
kind: SecurityPolicy
metadata:
  name: rollout-dashboard-auth
  namespace: kuberik-system
spec:
  targetRefs:
    - group: gateway.networking.k8s.io
      kind: HTTPRoute
      name: rollout-dashboard
  extAuth:
    # Envoy Gateway only forwards these client headers to oauth2-proxy.
    # Without Cookie, the session cookie set by /oauth2/callback never reaches
    # oauth2-proxy and the dashboard loops back to Dex after every sign-in.
    # Authorization carries bearer tokens (vite dev proxy, hub->spoke fan-out).
    headersToExtAuth:
      - Cookie
      - Authorization
    http:
      backendRefs:
        - name: oauth2-proxy
          namespace: auth-system
          port: 4180
      headersToBackend:
        - Authorization
        - X-Auth-Request-User
        - X-Auth-Request-Email
        - X-Auth-Request-Access-Token
EOF
