# hello-s3

The hello-world releases promoted dev → staging → prod by the
environment-controller's **s3 backend** instead of GitHub Deployments.

- `scripts/setup-localstack.sh` runs LocalStack (`kuberik-localstack`, joined to
  the docker `kind` network as `localstack`) with bucket `kuberik-environments`,
  an SNS topic fed by the bucket's object events, and one SQS queue per cluster
  (`kuberik-environments-rollout-prod`, `kuberik-environments-rollout-dev`).
  `setup-multi-cluster-dev.sh` calls it; `cleanup-multi-cluster-dev.sh` removes it.
- Each tier's namespace (`hello-s3-<env>`) holds an `EnvironmentStore` pointing
  at the bucket with static LocalStack keys and its cluster's queue, and an
  `Environment` with `backend.type: s3`.
- dev and staging run on `rollout-dev`, prod on `rollout-prod`. Every cluster
  reads what the others wrote to the bucket; an SQS event reconciles the next
  tier within about a second of the upstream bake.
- Gate-only: the Rollout bakes each release and gates the next tier; nothing
  is deployed.

`setup-dev-environment.sh` applies it only when the cluster's
environment-controller serves `EnvironmentStore` (kuberik/environment-controller#12).

Inspect the store:

```bash
docker exec kuberik-localstack awslocal s3 ls --recursive s3://kuberik-environments/
```
