#!/usr/bin/env bash
# End-to-end check of dashboard sign-in by impersonation on a throwaway kind
# cluster whose kube-apiserver has NO --oidc-* flags.
#
#   CHART=../kuberik/chart/kuberik hack/impersonation-e2e/run.sh
#
# Deploys a fake issuer (issuer/), the kuberik chart with the dashboard built
# from this checkout, and checks: no/expired/wrong-audience/spoofed-header
# requests get 401; a user in a bound group sees and pins a rollout; a user
# without a binding sees nothing and gets 403 naming the impersonated user.
# Deletes the cluster on exit (KEEP=1 keeps it).
set -euo pipefail
NAME=impersonation-e2e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
CHART="$(cd "${CHART:?set CHART to the kuberik chart directory}" && pwd)"
WORK="${WORK:-$HERE/.out}"
mkdir -p "$WORK"
export KUBECONFIG="$WORK/kubeconfig"
ISSUER=http://issuer.issuer.svc.cluster.local
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got $2, want $3"; fail=1; fi; }

cleanup() {
  [ -n "${PF1:-}" ] && kill "$PF1" 2>/dev/null || true
  [ -n "${PF2:-}" ] && kill "$PF2" 2>/dev/null || true
  [ -z "${KEEP:-}" ] && kind delete cluster --name "$NAME" --kubeconfig "$KUBECONFIG" || true
}
trap cleanup EXIT

kind create cluster --name "$NAME" --kubeconfig "$KUBECONFIG" --wait 120s
if docker exec "$NAME-control-plane" grep -q -- --oidc /etc/kubernetes/manifests/kube-apiserver.yaml; then
  echo "kube-apiserver has --oidc flags; this test needs a cluster without them"; exit 1
fi

export KO_DOCKER_REPO=kind.local KIND_CLUSTER_NAME="$NAME"
DASH_IMG=$(cd "$ROOT" && ko build . --platform=linux/amd64)
ISSUER_IMG=$(cd "$ROOT" && ko build ./hack/impersonation-e2e/issuer --platform=linux/amd64)

kubectl create namespace issuer
kubectl -n issuer create deployment issuer --image="$ISSUER_IMG" --port=8080
kubectl -n issuer set env deployment/issuer ISSUER_URL="$ISSUER" AUDIENCE=kuberik-cluster
kubectl -n issuer patch deployment issuer --type=json -p '[{"op":"add","path":"/spec/template/spec/containers/0/imagePullPolicy","value":"IfNotPresent"}]'
kubectl -n issuer expose deployment issuer --port=80 --target-port=8080

helm install kuberik "$CHART" --namespace kuberik-system --create-namespace --set createNamespace=false \
  --set rolloutController.enabled=false --set releaseController.enabled=false \
  --set dashboard.enabled=true \
  --set dashboard.image.repository="${DASH_IMG%:*}" --set dashboard.image.tag="${DASH_IMG##*:}" \
  --set auth.oidc.issuerUrl="$ISSUER" --set auth.oidc.clientId=kuberik-cluster
kubectl -n issuer rollout status deployment/issuer --timeout=120s
kubectl -n kuberik-system rollout status deployment/rollout-dashboard --timeout=180s

kubectl create namespace team-a
kubectl apply -f - <<'EOF'
apiVersion: kuberik.com/v1alpha1
kind: Rollout
metadata:
  name: web
  namespace: team-a
spec:
  releaseSourceRef:
    name: web
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: kuberik-operator
  namespace: team-a
rules:
  - apiGroups: [kuberik.com]
    resources: [rollouts]
    verbs: [get, list, watch, patch, update]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: deployers-operate-rollouts
  namespace: team-a
subjects:
  - kind: Group
    name: deployers
    apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: Role
  name: kuberik-operator
  apiGroup: rbac.authorization.k8s.io
EOF

kubectl -n kuberik-system port-forward svc/rollout-dashboard 18080:80 >/dev/null & PF1=$!
kubectl -n issuer port-forward svc/issuer 18081:80 >/dev/null & PF2=$!
for _ in $(seq 30); do curl -sf localhost:18080/api/health >/dev/null && curl -sf localhost:18081/keys >/dev/null && break; sleep 1; done

mint() { curl -sf "localhost:18081/mint?$1"; }
ALICE=$(mint "email=alice@example.com&groups=deployers")
BOB=$(mint "email=bob@example.com")
EXPIRED=$(mint "email=alice@example.com&groups=deployers&expired=1")
WRONGAUD=$(mint "email=alice@example.com&groups=deployers&aud=other")
code() { curl -s -o "$WORK/body" -w '%{http_code}' "$@"; }

# The read cache may still be warming; wait for a 200 as alice.
for _ in $(seq 60); do [ "$(code -H "Authorization: Bearer $ALICE" localhost:18080/api/rollouts)" = 200 ] && break; sleep 2; done

check "no token -> 401" "$(code localhost:18080/api/rollouts)" 401
check "spoofed identity headers -> 401" "$(code -H 'X-Auth-Request-Email: alice@example.com' -H 'X-Forwarded-Email: alice@example.com' localhost:18080/api/rollouts)" 401
check "expired token -> 401" "$(code -H "Authorization: Bearer $EXPIRED" localhost:18080/api/rollouts)" 401
check "wrong audience -> 401" "$(code -H "Authorization: Bearer $WRONGAUD" localhost:18080/api/rollouts)" 401

check "alice lists rollouts" "$(code -H "Authorization: Bearer $ALICE" localhost:18080/api/rollouts)" 200
check "alice sees team-a/web" "$(jq -r '[.rollouts.items[]? | .metadata.namespace+"/"+.metadata.name] | index("team-a/web") != null' "$WORK/body")" true
check "bob lists rollouts" "$(code -H "Authorization: Bearer $BOB" localhost:18080/api/rollouts)" 200
check "bob sees nothing" "$(jq -r '[.rollouts.items[]?] | length' "$WORK/body")" 0

check "alice pins (200)" "$(code -X POST -H "Authorization: Bearer $ALICE" -H 'Content-Type: application/json' -d '{"version":"1.2.3"}' localhost:18080/api/rollouts/team-a/web/pin)" 200
check "pin landed" "$(kubectl -n team-a get rollout web -o jsonpath='{.spec.wantedVersion}')" 1.2.3
check "bob pin -> 403" "$(code -X POST -H "Authorization: Bearer $BOB" -H 'Content-Type: application/json' -d '{"version":"9.9.9"}' localhost:18080/api/rollouts/team-a/web/pin)" 403
echo "bob's 403 body: $(cat "$WORK/body")"
check "403 names the impersonated user" "$(grep -c 'bob@example.com' "$WORK/body")" 1
check "bob did not change the pin" "$(kubectl -n team-a get rollout web -o jsonpath='{.spec.wantedVersion}')" 1.2.3

exit $fail
