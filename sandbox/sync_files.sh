#!/bin/bash
# Sync files from S3 to workspace

set -e

echo "[Sandbox] Starting file sync..."

# Sync files from S3 if configured
if [ -n "$S3_BUCKET" ] && [ -n "$S3_PREFIX" ]; then
    echo "[Sandbox] Syncing from s3://${S3_BUCKET}/${S3_PREFIX}/files/"
    aws s3 sync "s3://${S3_BUCKET}/${S3_PREFIX}/files/" "${WORKSPACE_DIR}/" --quiet || true
    echo "[Sandbox] Sync complete"
fi

echo "[Sandbox] Ready for execution"
