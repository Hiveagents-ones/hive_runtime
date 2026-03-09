#!/bin/bash
# HiveCore ECS Fargate 部署脚本
set -e

REGION="ap-northeast-1"
ACCOUNT_ID="123456789012"
CLUSTER_NAME="hivecore-cluster"
ECR_API="$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/hivecore/api"
ECR_WORKER="$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/hivecore/worker"

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
echo_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
echo_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# 检查 Docker
check_docker() {
    if ! command -v docker &> /dev/null; then
        echo_error "Docker 未安装"
        exit 1
    fi
    echo_info "Docker 检查通过"
}

# 登录 ECR
login_ecr() {
    echo_info "登录 ECR..."
    aws ecr get-login-password --region $REGION | \
        docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com
}

# 构建镜像
build_images() {
    cd /Users/prayer/yiju

    echo_info "构建 API 镜像..."
    docker build -f Dockerfile.api -t hivecore/api:latest .
    docker tag hivecore/api:latest $ECR_API:latest
    docker tag hivecore/api:latest $ECR_API:$(date +%Y%m%d-%H%M%S)

    echo_info "构建 Worker 镜像..."
    docker build -f Dockerfile.worker -t hivecore/worker:latest .
    docker tag hivecore/worker:latest $ECR_WORKER:latest
    docker tag hivecore/worker:latest $ECR_WORKER:$(date +%Y%m%d-%H%M%S)
}

# 推送镜像
push_images() {
    echo_info "推送 API 镜像..."
    docker push $ECR_API:latest

    echo_info "推送 Worker 镜像..."
    docker push $ECR_WORKER:latest
}

# 注册任务定义
register_task_definitions() {
    echo_info "注册 API 任务定义..."
    aws ecs register-task-definition \
        --cli-input-json file:///Users/prayer/yiju/deploy/ecs-task-api.json \
        --region $REGION

    echo_info "注册 Worker 任务定义..."
    aws ecs register-task-definition \
        --cli-input-json file:///Users/prayer/yiju/deploy/ecs-task-worker.json \
        --region $REGION
}

# 更新服务
update_services() {
    echo_info "更新 API 服务..."
    aws ecs update-service \
        --cluster $CLUSTER_NAME \
        --service hivecore-api \
        --force-new-deployment \
        --region $REGION || echo_warn "API 服务可能不存在，跳过更新"

    echo_info "更新 Worker 服务..."
    aws ecs update-service \
        --cluster $CLUSTER_NAME \
        --service hivecore-worker \
        --force-new-deployment \
        --region $REGION || echo_warn "Worker 服务可能不存在，跳过更新"
}

# 创建服务（首次部署）
create_services() {
    echo_info "创建 API 服务..."
    aws ecs create-service \
        --cluster $CLUSTER_NAME \
        --service-name hivecore-api \
        --task-definition hivecore-api \
        --desired-count 2 \
        --launch-type FARGATE \
        --network-configuration "awsvpcConfiguration={subnets=[subnet-085c1a01a75163a86,subnet-0078bf20f1aa30f5d],securityGroups=[<REDACTED_SG_ID>],assignPublicIp=ENABLED}" \
        --load-balancers "targetGroupArn=TBD,containerName=api,containerPort=8000" \
        --region $REGION || echo_warn "API 服务可能已存在"

    echo_info "创建 Worker 服务..."
    aws ecs create-service \
        --cluster $CLUSTER_NAME \
        --service-name hivecore-worker \
        --task-definition hivecore-worker \
        --desired-count 1 \
        --launch-type FARGATE \
        --network-configuration "awsvpcConfiguration={subnets=[subnet-085c1a01a75163a86,subnet-0078bf20f1aa30f5d],securityGroups=[<REDACTED_SG_ID>],assignPublicIp=ENABLED}" \
        --region $REGION || echo_warn "Worker 服务可能已存在"
}

# 查看服务状态
check_status() {
    echo_info "检查服务状态..."
    aws ecs describe-services \
        --cluster $CLUSTER_NAME \
        --services hivecore-api hivecore-worker \
        --region $REGION \
        --query 'services[*].[serviceName,status,runningCount,desiredCount]' \
        --output table
}

# 主流程
case "${1:-all}" in
    build)
        check_docker
        login_ecr
        build_images
        ;;
    push)
        login_ecr
        push_images
        ;;
    deploy)
        register_task_definitions
        update_services
        ;;
    create)
        register_task_definitions
        create_services
        ;;
    status)
        check_status
        ;;
    all)
        check_docker
        login_ecr
        build_images
        push_images
        register_task_definitions
        update_services
        check_status
        ;;
    *)
        echo "用法: $0 {build|push|deploy|create|status|all}"
        echo "  build  - 构建 Docker 镜像"
        echo "  push   - 推送镜像到 ECR"
        echo "  deploy - 注册任务定义并更新服务"
        echo "  create - 首次创建服务"
        echo "  status - 查看服务状态"
        echo "  all    - 执行所有步骤"
        exit 1
        ;;
esac

echo_info "完成!"
