#!/bin/bash
# Deploy HiveCore Orchestrator container to ECR + register ECS Task Definition.
#
# Usage:
#   cd /path/to/yiju
#   bash deploy/orchestrator/deploy.sh
#
# Prerequisites:
#   - AWS CLI configured with appropriate credentials
#   - Docker running locally
#   - ECR repository "hivecore/orchestrator" exists
#
set -euo pipefail

REGION="${AWS_DEFAULT_REGION:-ap-northeast-1}"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ECR_REPO="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com/hivecore/orchestrator"
IMAGE_TAG="${1:-latest}"
FULL_IMAGE="${ECR_REPO}:${IMAGE_TAG}"

echo "==========================================="
echo "HiveCore Orchestrator Deployment"
echo "  Region:  ${REGION}"
echo "  Account: ${ACCOUNT_ID}"
echo "  Image:   ${FULL_IMAGE}"
echo "==========================================="

# ── 1. ECR Login ──────────────────────────────────────────
echo "[1/5] Logging in to ECR..."
aws ecr get-login-password --region "${REGION}" \
    | docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"

# ── 2. Create ECR repo if not exists ─────────────────────
echo "[2/5] Ensuring ECR repository exists..."
aws ecr describe-repositories --repository-names hivecore/orchestrator --region "${REGION}" 2>/dev/null || \
    aws ecr create-repository --repository-name hivecore/orchestrator --region "${REGION}"

# ── 3. Build Docker image ────────────────────────────────
echo "[3/5] Building Docker image..."
docker build \
    --platform linux/amd64 \
    --build-arg USE_CHINA_MIRROR=${USE_CHINA_MIRROR:-false} \
    -t hivecore/orchestrator:${IMAGE_TAG} \
    -f deploy/orchestrator/Dockerfile \
    .

docker tag hivecore/orchestrator:${IMAGE_TAG} "${FULL_IMAGE}"

# ── 4. Push to ECR ───────────────────────────────────────
echo "[4/5] Pushing image to ECR..."
docker push "${FULL_IMAGE}"

# ── 5. Register ECS Task Definition ─────────────────────
echo "[5/5] Registering ECS task definition..."

# Create CloudWatch log group if not exists
aws logs create-log-group \
    --log-group-name /ecs/hivecore/orchestrator \
    --region "${REGION}" 2>/dev/null || true

# Generate task definition with correct account/image
TASK_DEF_FILE=$(mktemp)
sed "s|<ACCOUNT_ID>|${ACCOUNT_ID}|g" deploy/orchestrator/ecs-task-definition.json \
    | sed "s|hivecore/orchestrator:latest|hivecore/orchestrator:${IMAGE_TAG}|g" \
    > "${TASK_DEF_FILE}"

aws ecs register-task-definition \
    --cli-input-json "file://${TASK_DEF_FILE}" \
    --region "${REGION}"
rm -f "${TASK_DEF_FILE}"

echo "==========================================="
echo "Deployment complete!"
echo ""
echo "  Image:           ${FULL_IMAGE}"
echo "  Task Definition: hivecore/orchestrator"
echo ""
echo "  Set env var on EC2:"
echo "    export ECS_ORCHESTRATOR_TASK_DEF=hivecore/orchestrator"
echo "==========================================="
