#!/usr/bin/env python3
"""Simple test without ECS Execute Command."""
import os
import sys
import time

import boto3

# Configuration
cluster = "hivecore-cluster"
task_def = "hivecore-sandbox"
s3_bucket = "hivecore-workspaces"
s3_prefix = "test-exec-simple"
region = "ap-northeast-1"


def main():
    ecs = boto3.client("ecs", region_name=region)

    # Start task
    print("Starting ECS task...")
    response = ecs.run_task(
        cluster=cluster,
        taskDefinition=task_def,
        launchType="FARGATE",
        networkConfiguration={
            "awsvpcConfiguration": {
                "subnets": ["subnet-02500862d92432bb2", "subnet-0078bf20f1aa30f5d"],
                "securityGroups": ["<REDACTED_SG_ID>"],
                "assignPublicIp": "DISABLED",
            }
        },
        overrides={
            "containerOverrides": [
                {
                    "name": "sandbox",
                    "environment": [
                        {"name": "TEST_MODE", "value": "true"},
                    ],
                }
            ]
        },
    )

    if not response.get("tasks"):
        print(f"Failed to start task: {response.get('failures')}")
        return 1

    task_arn = response["tasks"][0]["taskArn"]
    task_id = task_arn.split("/")[-1]
    print(f"Task started: {task_id}")

    # Wait for task to be running
    print("Waiting for task to be RUNNING...")
    for i in range(60):
        desc = ecs.describe_tasks(cluster=cluster, tasks=[task_arn])
        status = desc["tasks"][0]["lastStatus"]
        print(f"  Status: {status}")
        if status == "RUNNING":
            break
        time.sleep(2)
    else:
        print("Task failed to start")
        ecs.stop_task(cluster=cluster, task=task_arn, reason="Test timeout")
        return 1

    # Get container details
    task_desc = ecs.describe_tasks(cluster=cluster, tasks=[task_arn])["tasks"][0]

    # Check attachments for ENI
    attachments = task_desc.get("attachments", [])
    container_ip = None
    for att in attachments:
        if att.get("type") == "ElasticNetworkInterface":
            for detail in att.get("details", []):
                if detail.get("name") == "privateIPv4Address":
                    container_ip = detail.get("value")

    print(f"Container IP: {container_ip}")

    # Test: Write a command to S3, wait for container to execute it
    s3 = boto3.client("s3", region_name=region)

    # Create command file
    cmd_key = f"{s3_prefix}/commands/test_cmd.sh"
    s3.put_object(
        Bucket=s3_bucket,
        Key=cmd_key,
        Body=b"#!/bin/bash\necho 'Hello from container!' > /tmp/test.txt\nls -la /workspace/\nenv | grep -i zhipu || echo 'ZHIPU not found'\n",
    )

    print(f"\nCommand written to S3: s3://{s3_bucket}/{cmd_key}")

    # Wait a bit then check results
    print("Waiting 10 seconds for container to potentially sync...")
    time.sleep(10)

    # Note: Without Execute Command, we can't actually trigger the container to run the command
    # The container only syncs from S3 at startup, not continuously

    print("\nNOTE: Without SessionManagerPlugin, we cannot execute commands in the container.")
    print("The container is running but we cannot interact with it.")
    print(f"\nTask ARN: {task_arn}")
    print(f"Container IP: {container_ip}")
    print(f"To stop: aws ecs stop-task --cluster {cluster} --task {task_arn} --region {region}")

    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)
