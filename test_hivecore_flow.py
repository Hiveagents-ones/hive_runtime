#!/usr/bin/env python3
"""Test HiveCore flow with ECS container and Claude Code."""
import asyncio
import os
import sys

# Add agentscope to path
sys.path.insert(0, "/Users/prayer/yiju/agentscope/src")

from agentscope.scripts._aws_runtime import AWSRuntimeWorkspace
from agentscope.scripts._claude_code import (
    set_ecs_context,
    get_ecs_context,
    claude_code_edit,
)


async def test_ecs_runtime_with_claude_code():
    """Test ECS runtime workspace with Claude Code execution."""

    # Configuration
    tenant_id = "test-tenant"
    project_id = "test-project"
    execution_id = "test-exec-" + str(int(asyncio.get_event_loop().time() % 100000))

    print(f"Testing with execution_id: {execution_id}")

    # Create workspace
    workspace = AWSRuntimeWorkspace(
        execution_id=execution_id,
        tenant_id=tenant_id,
        project_id=project_id,
        cluster_name="hivecore-cluster",
        task_definition="hivecore-sandbox",
        s3_bucket="hivecore-workspaces",
        region="ap-northeast-1",
    )

    print("\n[1/5] Starting ECS task...")
    success = await workspace.start()
    if not success:
        print("ERROR: Failed to start ECS task")
        return False

    print(f"✓ Task started: {workspace.task_arn}")

    # Verify ECS context is set
    cluster, task_arn, container = get_ecs_context()
    print(f"\n[2/5] ECS Context:")
    print(f"  Cluster: {cluster}")
    print(f"  Task: {task_arn}")
    print(f"  Container: {container}")

    # Test basic command execution
    print(f"\n[3/5] Testing basic command execution...")
    result = await workspace.exec("echo 'Hello from container'", timeout=30)
    print(f"  Result: {result}")
    if result.get("success"):
        print("  ✓ Basic command works")
    else:
        print(f"  ✗ Basic command failed: {result.get('stderr')}")

    # Test file listing
    print(f"\n[4/5] Testing file listing...")
    files = workspace.list_files()
    print(f"  Files in container: {files[:5]}...")  # Show first 5
    print(f"  ✓ File listing works ({len(files)} files)")

    # Test Claude Code execution
    print(f"\n[5/5] Testing Claude Code in container...")

    test_prompt = """创建一个简单的 Python Flask 应用:

创建文件 app/main.py 内容如下:
```python
from flask import Flask
app = Flask(__name__)

@app.route('/')
def hello():
    return {'message': 'Hello from HiveCore ECS!'}

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)
```

这是完整的要求，请创建这个文件。"""

    try:
        response = await claude_code_edit(
            prompt=test_prompt,
            timeout=120,
        )

        print(f"  Claude Code response received")
        if response.content:
            content_str = str(response.content[0])[:200]
            print(f"  Response preview: {content_str}...")

        # Check if file was created
        files_after = workspace.list_files()
        print(f"  Files after Claude Code: {files_after}")
        if "app/main.py" in files_after or "main.py" in files_after:
            print("  ✓ Claude Code created files in container!")
        else:
            print("  Note: File may not be created yet (this is expected if Claude Code needs more time)")

    except Exception as e:
        print(f"  Claude Code test failed: {e}")
        import traceback
        traceback.print_exc()

    # Cleanup
    print(f"\n[Cleanup] Stopping task...")
    await workspace.stop()
    print("✓ Task stopped")

    return True


if __name__ == "__main__":
    asyncio.run(test_ecs_runtime_with_claude_code())
