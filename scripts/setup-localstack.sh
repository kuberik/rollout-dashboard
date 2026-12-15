#!/bin/bash
# LocalStack for the environment-controller's s3 backend (example/hello-s3).
#
# Runs one LocalStack container (S3, SQS, SNS) shared by every dev cluster and
# creates what the backend needs:
#   - bucket  kuberik-environments (not versioned: LocalStack 4.9 sometimes
#     answers a GET right after concurrent PUTs on a versioned bucket with
#     the previous version; on AWS keep versioning on)
#   - topic   kuberik-environments-events, fed by the bucket's object events
#   - one SQS queue per cluster, kuberik-environments-<cluster>, subscribed to
#     the topic (each cluster's controller consumes its own queue)
#
# Pods reach it as http://localstack:4566 over the docker "kind" network; the
# host reaches it on 127.0.0.1:4566. Idempotent: re-running keeps the container
# and its data. LocalStack Community keeps no state across container restarts;
# re-run this script after one (the controllers re-register their history).
#
# Usage: setup-localstack.sh <cluster>...   e.g. setup-localstack.sh rollout-prod rollout-dev
set -euo pipefail

NAME="${LOCALSTACK_CONTAINER:-kuberik-localstack}"
IMAGE="${LOCALSTACK_IMAGE:-localstack/localstack:4.9}"
BUCKET=kuberik-environments
TOPIC=kuberik-environments-events

if ! docker inspect "${NAME}" >/dev/null 2>&1; then
  docker run -d --name "${NAME}" --restart unless-stopped \
    -p 127.0.0.1:4566:4566 -e SERVICES=s3,sqs,sns "${IMAGE}" >/dev/null
fi
docker start "${NAME}" >/dev/null
# kind creates the "kind" network with its first cluster.
if docker network inspect kind >/dev/null 2>&1 && \
   ! docker inspect -f '{{json .NetworkSettings.Networks}}' "${NAME}" | grep -q '"kind"'; then
  docker network connect --alias localstack kind "${NAME}"
fi

for _ in $(seq 1 60); do
  docker exec "${NAME}" curl -sf http://localhost:4566/_localstack/health 2>/dev/null | grep -q '"s3": "running"' && break
  sleep 2
done

aws() { docker exec "${NAME}" awslocal "$@"; }
aws s3api head-bucket --bucket "${BUCKET}" 2>/dev/null || aws s3api create-bucket --bucket "${BUCKET}" >/dev/null
aws s3api put-bucket-versioning --bucket "${BUCKET}" --versioning-configuration Status=Suspended
TOPIC_ARN=$(aws sns create-topic --name "${TOPIC}" --query TopicArn --output text)
for cluster in "$@"; do
  QUEUE_URL=$(aws sqs create-queue --queue-name "${BUCKET}-${cluster}" --query QueueUrl --output text)
  QUEUE_ARN=$(aws sqs get-queue-attributes --queue-url "${QUEUE_URL}" --attribute-names QueueArn --query Attributes.QueueArn --output text)
  aws sns subscribe --topic-arn "${TOPIC_ARN}" --protocol sqs --notification-endpoint "${QUEUE_ARN}" >/dev/null
  echo "queue for ${cluster}: http://localstack:4566/000000000000/${BUCKET}-${cluster}"
done
aws s3api put-bucket-notification-configuration --bucket "${BUCKET}" --notification-configuration \
  "{\"TopicConfigurations\":[{\"TopicArn\":\"${TOPIC_ARN}\",\"Events\":[\"s3:ObjectCreated:*\",\"s3:ObjectRemoved:*\"]}]}"
echo "LocalStack ${NAME}: bucket ${BUCKET}, topic ${TOPIC}"
