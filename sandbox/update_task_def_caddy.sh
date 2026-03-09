#!/bin/bash
# Update ECS task definition to use single port (8080) for Caddy reverse proxy
# This script:
# 1. Gets current task definition
# 2. Modifies port mappings to only 8080
# 3. Registers new task definition

set -e

TASK_FAMILY="hivecore-sandbox"
REGION="ap-northeast-1"

echo "[1/4] Getting current task definition..."
CURRENT_TASK_DEF=$(aws ecs describe-task-definition \
    --task-definition $TASK_FAMILY \
    --region $REGION \
    --query 'taskDefinition')

echo "[2/4] Creating new task definition with single port..."
# Remove fields that can't be in register-task-definition
NEW_TASK_DEF=$(echo "$CURRENT_TASK_DEF" | jq '
    del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities, .registeredAt, .registeredBy) |
    .containerDefinitions[0].portMappings = [
        {"containerPort": 8080, "hostPort": 8080, "protocol": "tcp"},
        {"containerPort": 8081, "hostPort": 8081, "protocol": "tcp"},
        {"containerPort": 8082, "hostPort": 8082, "protocol": "tcp"},
        {"containerPort": 8083, "hostPort": 8083, "protocol": "tcp"},
        {"containerPort": 8084, "hostPort": 8084, "protocol": "tcp"},
        {"containerPort": 8085, "hostPort": 8085, "protocol": "tcp"}
    ]
')

# Save to temp file
TEMP_FILE="/tmp/sandbox-task-def-caddy.json"
echo "$NEW_TASK_DEF" > "$TEMP_FILE"
echo "   Saved to $TEMP_FILE"

echo "[3/4] Registering new task definition..."
NEW_REVISION=$(aws ecs register-task-definition \
    --cli-input-json "file://$TEMP_FILE" \
    --region $REGION \
    --query 'taskDefinition.revision' \
    --output text)

echo "[4/4] New task definition registered: $TASK_FAMILY:$NEW_REVISION"

echo ""
echo "Port mappings:"
echo "  8080       - Caddy reverse proxy (primary entry point)"
echo "  8081-8085  - Reserved service ports (5 consecutive ports)"
echo ""
echo "New containers will use this configuration."
echo "Existing containers are unaffected until restarted."
