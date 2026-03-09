#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ClaudeCode Task Agent - 在容器内运行，监听任务队列并执行 ClaudeCode

职责:
1. 从 Redis 队列获取任务
2. 执行 ClaudeCode CLI
3. 解析输出，发送结果回调
"""
import os
import sys
import json
import time
import select
import subprocess
import logging
import signal
import asyncio
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Optional, Any
from dataclasses import dataclass, asdict, field

# 配置日志
logging.basicConfig(
    level=logging.INFO,
    format='[TaskAgent] %(asctime)s - %(levelname)s - %(message)s',
    stream=sys.stdout,
)
logger = logging.getLogger(__name__)

# 延迟导入，确保依赖检查
def get_redis_client():
    """获取 Redis 客户端"""
    try:
        import redis
        return redis.from_url(REDIS_URL, decode_responses=True)
    except ImportError:
        logger.error("redis package not installed. Run: pip install redis")
        sys.exit(1)

def get_ecs_task_arn_suffix() -> str:
    """从 ECS 元数据获取当前容器的 task ARN 后缀。

    Returns:
        `str`:
            task ARN 的最后一部分（如 abc123def456），如果不在 ECS 环境则返回空字符串
    """
    import urllib.request
    metadata_uri = os.environ.get('ECS_CONTAINER_METADATA_URI_V4')
    if not metadata_uri:
        return ''
    try:
        with urllib.request.urlopen(f"{metadata_uri}/task", timeout=5) as resp:
            data = json.loads(resp.read().decode())
            task_arn = data.get('TaskARN', '')
            # task_arn 格式: arn:aws:ecs:ap-northeast-1:123456789:task/hivecore-cluster/abc123def456
            return task_arn.split('/')[-1] if task_arn else ''
    except Exception as e:
        logger.warning(f"Failed to get ECS task ARN: {e}")
        return ''


def send_http_callback(url: str, data: dict, timeout: int = 30, retries: int = 3) -> bool:
    """发送 HTTP 回调，带重试机制。"""
    for attempt in range(retries):
        try:
            import requests
            response = requests.post(url, json=data, timeout=timeout)
            if response.status_code == 200:
                return True
            logger.warning(f"HTTP callback returned {response.status_code} (attempt {attempt + 1}/{retries})")
        except ImportError:
            # 如果没有 requests，用 urllib
            import urllib.request
            import urllib.error
            req = urllib.request.Request(
                url,
                data=json.dumps(data).encode('utf-8'),
                headers={'Content-Type': 'application/json'},
                method='POST',
            )
            try:
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    if resp.status == 200:
                        return True
                    logger.warning(f"HTTP callback returned {resp.status} (attempt {attempt + 1}/{retries})")
            except urllib.error.URLError as e:
                logger.error(f"HTTP callback failed (attempt {attempt + 1}/{retries}): {e}")
        except Exception as e:
            logger.error(f"HTTP callback error (attempt {attempt + 1}/{retries}): {e}")

        if attempt < retries - 1:
            wait = 2 ** attempt  # 1s, 2s exponential backoff
            logger.info(f"Retrying callback in {wait}s...")
            time.sleep(wait)

    return False


# 配置（从环境变量读取）
REDIS_URL = os.environ.get('REDIS_URL', 'redis://localhost:6379/0')
PROJECT_ID = os.environ.get('PROJECT_ID', 'default')
EXECUTION_ROUND_ID = os.environ.get('EXECUTION_ROUND_ID', '')
BACKEND_URL = os.environ.get('BACKEND_URL', 'http://localhost:8000')
WORKSPACE_DIR = os.environ.get('WORKSPACE_DIR', '/workspace')
ANTHROPIC_API_KEY = os.environ.get('ANTHROPIC_API_KEY', '')
ANTHROPIC_BASE_URL = os.environ.get('ANTHROPIC_BASE_URL', '')
ANTHROPIC_AUTH_TOKEN = os.environ.get('ANTHROPIC_AUTH_TOKEN', '')
CLAUDE_CODE_MODEL = os.environ.get('CLAUDE_CODE_MODEL', '')  # e.g. minimax/minimax-m2.5

# 并发配置
MAX_CONCURRENT_TASKS = int(os.environ.get('MAX_CONCURRENT_TASKS', '1'))  # 默认串行
PARALLEL_EXECUTION = os.environ.get('PARALLEL_EXECUTION', 'false').lower() == 'true'

# 队列名称 - 使用 task_arn_suffix 确保每个 ECS 任务有专属队列
TASK_ARN_SUFFIX = get_ecs_task_arn_suffix()
TASK_QUEUE = f"claudecode:tasks:{PROJECT_ID}:{TASK_ARN_SUFFIX}" if TASK_ARN_SUFFIX else f"claudecode:tasks:{PROJECT_ID}"
MERGE_QUEUE = f"claudecode:merge:{PROJECT_ID}:{TASK_ARN_SUFFIX}" if TASK_ARN_SUFFIX else f"claudecode:merge:{PROJECT_ID}"
RESULT_KEY_PREFIX = "claudecode:results:"


@dataclass
class TaskRequest:
    """任务请求"""
    task_id: str
    checkpoint_id: str
    execution_round_id: str
    tool_call: dict
    callback_url: str
    timeout: int = 3600  # 默认 1 小时超时
    max_retries: int = 2  # 超时重试次数（0=不重试）
    is_acceptance: bool = False  # 是否是验收任务
    is_preview: bool = False  # 是否是预览启动任务
    session_id: str | None = None  # 预览 session ID
    worktree_dir: str | None = None  # Agent 专属 worktree 目录（并行执行时使用）
    agent_id: str | None = None  # Agent 标识
    task_type: str = "claudecode"  # "claudecode" | "init" | "restart_preview" | "finalize"
    init_commands: list[dict] | None = None  # init 任务的命令列表
    preview_port: int = 8081  # restart_preview 使用的端口
    finalize_config: dict | None = None  # finalize 任务的配置
    llm_overrides: dict | None = None  # per-task LLM 配置覆盖（验收用视觉模型）
    tenant_id: str = ''  # SSE 事件上下文：租户 ID
    agent_display_name: str = ''  # SSE 事件上下文：Agent 显示名

    @classmethod
    def from_dict(cls, data: dict) -> 'TaskRequest':
        return cls(
            task_id=data['task_id'],
            checkpoint_id=data.get('checkpoint_id', ''),
            execution_round_id=data['execution_round_id'],
            tool_call=data.get('tool_call', {}),
            callback_url=data['callback_url'],
            timeout=data.get('timeout', 3600),
            is_acceptance=data.get('is_acceptance', False),
            is_preview=data.get('is_preview', False),
            session_id=data.get('session_id'),
            worktree_dir=data.get('worktree_dir'),
            agent_id=data.get('agent_id'),
            task_type=data.get('task_type', 'claudecode'),
            init_commands=data.get('init_commands'),
            preview_port=data.get('preview_port', 8081),
            finalize_config=data.get('finalize_config'),
            llm_overrides=data.get('llm_overrides'),
            tenant_id=data.get('tenant_id', ''),
            agent_display_name=data.get('agent_display_name', ''),
            max_retries=data.get('max_retries', 2),
        )


@dataclass
class TaskResult:
    """任务结果"""
    task_id: str
    success: bool
    result: Optional[dict] = None
    error: Optional[str] = None
    duration_ms: float = 0
    stdout: str = ""
    stderr: str = ""
    usage: dict = field(default_factory=dict)


class TaskAgent:
    """任务执行代理 - 支持并发消费"""

    def __init__(self):
        self.redis = None
        self.running = True

        # 并发配置
        self.max_concurrent = MAX_CONCURRENT_TASKS
        self.parallel_enabled = PARALLEL_EXECUTION
        self.executor = ThreadPoolExecutor(max_workers=max(self.max_concurrent, 1))
        self.active_tasks: dict[str, asyncio.Task] = {}
        self._task_is_merge: dict[str, bool] = {}

        # Preview ↔ Acceptance 协调：
        # Event 初始为 set（无 preview 挂起 → acceptance 可立即执行）
        # 收到 preview 任务时 clear，preview 完成后 set
        self._preview_done = threading.Event()
        self._preview_done.set()

        # 注册信号处理
        signal.signal(signal.SIGTERM, self._handle_shutdown)
        signal.signal(signal.SIGINT, self._handle_shutdown)

    def _handle_shutdown(self, signum, frame):
        logger.info(f"Received signal {signum}, shutting down gracefully...")
        self.running = False

    def _connect_redis(self):
        """连接 Redis，带重试"""
        max_retries = 10
        retry_delay = 5

        for attempt in range(max_retries):
            try:
                self.redis = get_redis_client()
                self.redis.ping()
                logger.info(f"Connected to Redis: {REDIS_URL}")
                return True
            except Exception as e:
                logger.warning(f"Redis connection attempt {attempt + 1}/{max_retries} failed: {e}")
                if attempt < max_retries - 1:
                    time.sleep(retry_delay)

        logger.error("Failed to connect to Redis after all retries")
        return False

    def _send_ready_callback(self):
        """Send ECS-ready callback to backend after startup.

        Notifies the backend that this container is up, directories are
        initialized, and the Task Agent is ready to accept tasks.  The
        backend will then push init commands and continue the execution
        flow — no Worker polling required.
        """
        callback_url = f"{BACKEND_URL}/api/v1/execution/ecs-ready-callback/"
        data = {
            'project_id': PROJECT_ID,
            'task_arn_suffix': TASK_ARN_SUFFIX,
        }

        logger.info(f"Sending ECS-ready callback to {callback_url}")
        success = send_http_callback(callback_url, data, timeout=15, retries=5)
        if success:
            logger.info("ECS-ready callback sent successfully")
        else:
            logger.warning(
                "ECS-ready callback failed after retries — "
                "backend may use fallback polling"
            )

    def run(self):
        """主循环 - 根据配置选择串行或并发模式"""
        logger.info("=" * 60)
        logger.info(f"Task Agent starting...")
        logger.info(f"  PROJECT_ID: {PROJECT_ID}")
        logger.info(f"  TASK_ARN_SUFFIX: {TASK_ARN_SUFFIX or '(not in ECS)'}")
        logger.info(f"  REDIS_URL: {REDIS_URL}")
        logger.info(f"  BACKEND_URL: {BACKEND_URL}")
        logger.info(f"  WORKSPACE_DIR: {WORKSPACE_DIR}")
        logger.info(f"  Task Queue: {TASK_QUEUE}")
        logger.info(f"  Merge Queue: {MERGE_QUEUE}")
        logger.info(f"  PARALLEL_EXECUTION: {self.parallel_enabled}")
        logger.info(f"  MAX_CONCURRENT_TASKS: {self.max_concurrent}")
        logger.info("=" * 60)

        if not self._connect_redis():
            sys.exit(1)

        # Notify backend that this container is ready (non-blocking)
        # This replaces the Worker-side ECS polling (ecs_init_task).
        threading.Thread(
            target=self._send_ready_callback, daemon=True,
        ).start()

        logger.info(f"Listening for tasks on queue: {TASK_QUEUE}")

        # 根据配置选择运行模式
        if self.parallel_enabled and self.max_concurrent > 1:
            logger.info("Running in PARALLEL mode")
            asyncio.run(self._run_async())
        else:
            logger.info("Running in SERIAL mode")
            self._run_serial()

        logger.info("Task Agent stopped")

    def _run_serial(self):
        """串行消费模式 - 传统 brpop 阻塞"""
        while self.running:
            try:
                # 优先检查 merge 队列（非阻塞）
                result = self.redis.rpop(MERGE_QUEUE)
                if result is None:
                    # 然后检查普通任务队列（阻塞等待）
                    brpop_result = self.redis.brpop(TASK_QUEUE, timeout=5)
                    if brpop_result is None:
                        continue
                    queue_name, result = brpop_result

                logger.info(f"Received task from queue")

                try:
                    task_data = json.loads(result)
                    task = TaskRequest.from_dict(task_data)
                    # Preview 任务入队时 clear event，阻塞后续 acceptance
                    if task.is_preview or task.task_type == 'restart_preview':
                        self._preview_done.clear()
                        logger.info(f"[Coord] Preview task dequeued, acceptance will wait")
                    logger.info(f"Processing task: {task.task_id}")
                    self._execute_task(task)
                except json.JSONDecodeError as e:
                    logger.error(f"Invalid JSON in task: {e}")
                except KeyError as e:
                    logger.error(f"Missing required field in task: {e}")

            except Exception as e:
                if self.running:
                    logger.exception(f"Error in main loop: {e}")
                    time.sleep(1)

    async def _run_async(self):
        """异步并发消费模式 - 支持多任务并行执行"""
        while self.running:
            try:
                # 清理已完成的任务
                self._cleanup_done_tasks()

                # 计算当前活跃的 merge 任务数
                active_merge_count = sum(
                    1 for tid in self.active_tasks
                    if self._task_is_merge.get(tid, False)
                )

                # 优先处理 merge 队列（串行：最多 1 个并发）
                if active_merge_count == 0:
                    result = self.redis.rpop(MERGE_QUEUE)
                    if result:
                        try:
                            task_data = json.loads(result)
                            task = TaskRequest.from_dict(task_data)
                            logger.info(f"Received MERGE task: {task.task_id}")
                            async_task = asyncio.create_task(
                                self._execute_task_async(task)
                            )
                            self.active_tasks[task.task_id] = async_task
                            self._task_is_merge[task.task_id] = True
                            continue  # merge 优先，立即回到循环顶部
                        except (json.JSONDecodeError, KeyError) as e:
                            logger.error(f"Invalid merge task: {e}")

                # 然后处理普通任务队列（并发）
                if len(self.active_tasks) < self.max_concurrent:
                    result = self.redis.rpop(TASK_QUEUE)
                    if result:
                        try:
                            task_data = json.loads(result)
                            task = TaskRequest.from_dict(task_data)
                            # Preview 任务入队时 clear event
                            if task.is_preview or task.task_type == 'restart_preview':
                                self._preview_done.clear()
                                logger.info(f"[Coord] Preview task dequeued, acceptance will wait")
                            logger.info(
                                f"Received task: {task.task_id}, "
                                f"active: {len(self.active_tasks)}/{self.max_concurrent}"
                            )
                            async_task = asyncio.create_task(
                                self._execute_task_async(task)
                            )
                            self.active_tasks[task.task_id] = async_task
                            self._task_is_merge[task.task_id] = False
                            continue
                        except json.JSONDecodeError as e:
                            logger.error(f"Invalid JSON in task: {e}")
                        except KeyError as e:
                            logger.error(f"Missing required field in task: {e}")

                await asyncio.sleep(0.3)

            except Exception as e:
                if self.running:
                    logger.exception(f"Error in async main loop: {e}")
                    await asyncio.sleep(1)

        # 等待所有活跃任务完成
        if self.active_tasks:
            logger.info(f"Waiting for {len(self.active_tasks)} active tasks to complete...")
            await asyncio.gather(*self.active_tasks.values(), return_exceptions=True)

    def _cleanup_done_tasks(self):
        """清理已完成的异步任务"""
        done_tasks = [
            task_id for task_id, task in self.active_tasks.items()
            if task.done()
        ]
        for task_id in done_tasks:
            task = self.active_tasks.pop(task_id)
            self._task_is_merge.pop(task_id, None)
            # 检查是否有异常
            try:
                task.result()
            except Exception as e:
                logger.error(f"Task {task_id} failed with exception: {e}")

    async def _execute_task_async(self, task: TaskRequest):
        """异步执行任务 - 在线程池中运行阻塞的 subprocess"""
        try:
            loop = asyncio.get_event_loop()
            await loop.run_in_executor(
                self.executor,
                self._execute_task,
                task,
            )
        except Exception as e:
            logger.exception(f"Async task execution failed: {e}")

    _sf_proxy_proc: Optional[subprocess.Popen] = None
    _sf_proxy_lock = threading.Lock()

    def _ensure_siliconflow_proxy(self, upstream_url: str) -> Optional[subprocess.Popen]:
        """Start SiliconFlow thinking-parameter proxy if not already running.

        SiliconFlow's Anthropic-compatible API requires thinking={type: enabled|disabled}
        but Claude Code CLI sends thinking={type: adaptive} which is rejected with 400.
        This proxy intercepts requests and overrides thinking to 'disabled'.

        Args:
            upstream_url (`str`):
                The SiliconFlow base URL (e.g. https://api.siliconflow.cn/)

        Returns:
            `Optional[subprocess.Popen]`:
                The proxy process, or None if proxy script not found
        """
        with self._sf_proxy_lock:
            # Check if proxy is already running
            if self._sf_proxy_proc and self._sf_proxy_proc.poll() is None:
                logger.info("SiliconFlow proxy already running (pid=%d)", self._sf_proxy_proc.pid)
                return self._sf_proxy_proc

            proxy_script = "/app/siliconflow_proxy.py"
            if not os.path.exists(proxy_script):
                logger.warning("SiliconFlow proxy script not found at %s", proxy_script)
                return None

            # Extract host from upstream URL
            from urllib.parse import urlparse
            parsed = urlparse(upstream_url)
            upstream_host = parsed.hostname or "api.siliconflow.cn"

            env = os.environ.copy()
            env["SF_PROXY_UPSTREAM"] = upstream_host
            env["SF_PROXY_PORT"] = "8901"

            logger.info("Starting SiliconFlow proxy: localhost:8901 -> %s", upstream_host)
            proc = subprocess.Popen(
                [sys.executable, proxy_script],
                env=env,
                stdout=sys.stdout,
                stderr=sys.stderr,
            )

            # Wait for proxy to be ready
            import time
            for i in range(10):
                time.sleep(0.5)
                if proc.poll() is not None:
                    logger.error("SiliconFlow proxy exited early with code %d", proc.returncode)
                    return None
                try:
                    import urllib.request
                    urllib.request.urlopen("http://localhost:8901/health", timeout=2)
                    logger.info("SiliconFlow proxy ready (pid=%d)", proc.pid)
                    TaskAgent._sf_proxy_proc = proc
                    return proc
                except Exception:
                    continue

            logger.error("SiliconFlow proxy failed to start within 5s")
            proc.kill()
            return None

    # ---------------------------------------------------------------
    # SSE 实时事件发布（ECS 容器内 → Redis pub/sub → 前端）
    # ---------------------------------------------------------------

    def _publish_sse_event(self, task: TaskRequest, event_type: str, data: dict):
        """通过 Redis pub/sub 发布 SSE 事件到前端。

        使用与 observability/pubsub.py:publish_event() 相同的频道和格式，
        同时追加到 Redis LIST 用于前端重连时加载历史。

        Args:
            task: 当前任务（提供 tenant_id, execution_round_id 等上下文）
            event_type: 事件类型 (tool_called, agent_thinking)
            data: 事件数据
        """
        if not task.tenant_id or not task.execution_round_id:
            return

        message = {
            'type': event_type,
            'data': data,
            'timestamp': datetime.now().isoformat(),
            'execution_round_id': task.execution_round_id,
        }
        msg_json = json.dumps(message, ensure_ascii=False, default=str)

        try:
            pipe = self.redis.pipeline(transaction=False)
            # 实时推送到两个频道（与 publish_event 一致）
            pipe.publish(f"sse:{task.tenant_id}", msg_json)
            pipe.publish(f"execution:{task.execution_round_id}", msg_json)
            # 持久化到 Redis LIST（供前端重连时加载历史）
            history_key = f"stream_events:{task.execution_round_id}"
            pipe.rpush(history_key, msg_json)
            pipe.expire(history_key, 7200)  # 2 小时 TTL
            pipe.execute()
        except Exception as e:
            logger.debug(f"Failed to publish SSE event: {e}")

    def _process_stream_line(self, task: TaskRequest, line: str) -> dict | None:
        """处理 stream-json 的一行输出，发布 SSE 事件。

        Args:
            task: 当前任务
            line: stdout 的一行

        Returns:
            如果是 result 类型则返回解析后的 dict，否则返回 None
        """
        line = line.strip()
        if not line:
            return None

        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            return None

        msg_type = msg.get('type', '')
        agent_name = task.agent_display_name or task.agent_id or 'agent'

        if msg_type == 'assistant':
            content = msg.get('message', {}).get('content', [])
            for block in content:
                if not isinstance(block, dict):
                    continue

                if block.get('type') == 'text':
                    text = block.get('text', '')
                    if text and len(text.strip()) >= 20:
                        self._publish_sse_event(task, 'agent_thinking', {
                            'execution_round_id': task.execution_round_id,
                            'agent_name': agent_name,
                            'thinking_content': text[:2000],
                            'thinking_type': 'reasoning',
                        })

                elif block.get('type') == 'tool_use':
                    tool_name = block.get('name', 'unknown')
                    tool_input = block.get('input', {})
                    # 截断大型输入
                    sanitized = {}
                    for k, v in tool_input.items():
                        if isinstance(v, str) and len(v) > 200:
                            sanitized[k] = f"{v[:200]}..."
                        else:
                            sanitized[k] = v

                    self._publish_sse_event(task, 'tool_called', {
                        'execution_round_id': task.execution_round_id,
                        'tool_name': tool_name,
                        'agent_id': task.agent_id or '',
                        'agent_name': agent_name,
                        'tool_input': sanitized,
                        'tool_output': '',
                        'success': True,
                        'duration_ms': 0,
                        'description': self._format_tool_desc(tool_name, sanitized),
                        'subtype': 'tool_call',
                    })

        elif msg_type == 'user':
            # tool_result: 只发简短的完成事件，不发完整输出（避免事件风暴）
            content = msg.get('message', {}).get('content', [])
            for block in content:
                if isinstance(block, dict) and block.get('type') == 'tool_result':
                    tool_id = block.get('tool_use_id', '')
                    is_error = block.get('is_error', False)
                    result_text = str(block.get('content', ''))[:200]
                    self._publish_sse_event(task, 'tool_called', {
                        'execution_round_id': task.execution_round_id,
                        'tool_name': '',
                        'agent_id': task.agent_id or '',
                        'agent_name': agent_name,
                        'tool_input': {},
                        'tool_output': result_text,
                        'success': not is_error,
                        'duration_ms': 0,
                        'description': f"{'✗' if is_error else '✓'} 工具返回",
                        'subtype': 'tool_result',
                    })

        elif msg_type == 'result':
            return msg

        return None

    @staticmethod
    def _format_tool_desc(tool_name: str, tool_input: dict) -> str:
        """生成简短的工具描述。"""
        if tool_name in ('Read', 'read_file'):
            path = tool_input.get('file_path') or tool_input.get('path', '')
            return f"读取文件 {path}"
        elif tool_name in ('Write', 'write_file'):
            path = tool_input.get('file_path') or tool_input.get('path', '')
            return f"写入文件 {path}"
        elif tool_name in ('Edit', 'edit_file'):
            path = tool_input.get('file_path') or tool_input.get('path', '')
            return f"编辑文件 {path}"
        elif tool_name in ('Bash', 'bash'):
            cmd = tool_input.get('command', '')[:80]
            return f"执行命令 {cmd}"
        elif tool_name in ('Glob', 'glob'):
            pattern = tool_input.get('pattern', '')
            return f"搜索文件 {pattern}"
        elif tool_name in ('Grep', 'grep'):
            pattern = tool_input.get('pattern', '')
            return f"搜索内容 {pattern}"
        else:
            return f"调用 {tool_name}"

    def _execute_task(self, task: TaskRequest):
        """执行单个任务"""
        if task.task_type == "init":
            return self._execute_init_task(task)
        if task.task_type == "restart_preview":
            return self._execute_restart_preview(task)
        if task.task_type == "finalize":
            return self._execute_finalize_task(task)

        # Acceptance 任务等待 preview 完成（最多 180 秒）
        if task.is_acceptance and not self._preview_done.is_set():
            logger.info(f"[Coord] Acceptance task waiting for preview to finish...")
            if self._preview_done.wait(timeout=180):
                logger.info(f"[Coord] Preview done, proceeding with acceptance")
            else:
                logger.warning(f"[Coord] Preview wait timed out after 180s, proceeding anyway")

        start_time = time.time()
        result = TaskResult(task_id=task.task_id, success=False)

        try:
            # 从 tool_call 提取参数
            tool_input = task.tool_call.get('input', {})
            prompt = tool_input.get('prompt', '')

            if not prompt:
                result.error = "No prompt provided in tool_call input"
                self._send_result(task, result)
                return

            # 注入工作目录约束（并行模式下必须，merge agent 除外）
            is_merge_agent = task.agent_id and task.agent_id.startswith('merge_agent_')
            if task.worktree_dir and not is_merge_agent:
                workspace_constraint = f"""【工作目录约束 - 必须严格遵守】

你的工作目录是: {task.worktree_dir}

🚫 禁止创建"项目名子目录"：
- 错误示例：{task.worktree_dir}/todo-app/package.json
- 错误示例：{task.worktree_dir}/my-project/src/
- 错误示例：{task.worktree_dir}/awesome-app/

✅ 允许的目录结构：

【单脚手架项目】（纯前端或纯后端）：
{task.worktree_dir}/
├── package.json (或 requirements.txt)
├── src/
├── public/
└── ...

【多脚手架项目】（前后端分离）：
{task.worktree_dir}/
├── frontend/          ← 前端项目根目录
│   ├── package.json
│   ├── src/
│   └── ...
├── backend/           ← 后端项目根目录
│   ├── package.json (或 requirements.txt)
│   ├── src/ (或 app/)
│   └── ...
└── README.md

🎯 判断规则：
- 如果任务只涉及单一技术栈 → 直接在 {task.worktree_dir}/ 创建
- 如果任务涉及前后端分离 → 使用 frontend/ + backend/ 结构
- 禁止使用项目名作为目录名（如 todo-app/、blog-system/）

🚫 其他禁止操作：
1. 禁止使用 cp、mv、rsync 复制文件到其他目录
2. 禁止修改 /workspace/delivery/ 或其他 agent 的工作目录
3. 禁止使用 cd 切换到其他目录后进行写操作

⚠️ 重要提醒：
- 当前目录 {task.worktree_dir} 就是项目根目录，不需要再创建项目文件夹
- 代码合并到 delivery 由系统自动通过 git cherry-pick 完成
- 完成后使用 git add 和 git commit 提交修改

🌐 预览端口配置：
- 系统通过 Caddy 反向代理对外暴露 8080 端口
- 可用服务端口：8081, 8082, 8083, 8084, 8085
- 配置服务时请使用上述端口，例如：
  - 前端服务：8081
  - 后端 API：8082
  - WebSocket：8083
- 服务必须绑定到 0.0.0.0（而非 localhost）

---

"""
                prompt = workspace_constraint + prompt
                logger.info(f"Injected workspace constraint for worktree: {task.worktree_dir}")

            # Determine effective LLM config (per-task override or global)
            if task.llm_overrides:
                effective_api_key = task.llm_overrides.get('ANTHROPIC_API_KEY', ANTHROPIC_API_KEY)
                effective_base_url = task.llm_overrides.get('ANTHROPIC_BASE_URL', ANTHROPIC_BASE_URL)
                effective_auth_token = task.llm_overrides.get('ANTHROPIC_AUTH_TOKEN', ANTHROPIC_AUTH_TOKEN)
                effective_model = task.llm_overrides.get('CLAUDE_CODE_MODEL', CLAUDE_CODE_MODEL)
                logger.info(
                    f"Using LLM override for task {task.task_id}: "
                    f"model={effective_model}, base_url={effective_base_url[:30]}..."
                )
            else:
                effective_api_key = ANTHROPIC_API_KEY
                effective_base_url = ANTHROPIC_BASE_URL
                effective_auth_token = ANTHROPIC_AUTH_TOKEN
                effective_model = CLAUDE_CODE_MODEL

            # Debug: log effective LLM config (mask API key for security)
            key_prefix = effective_api_key[:10] if effective_api_key else 'EMPTY'
            logger.info(
                f"Effective LLM: model={effective_model}, "
                f"base_url={effective_base_url}, "
                f"api_key={key_prefix}..., "
                f"auth_token={'set' if effective_auth_token else 'empty'}"
            )

            # SiliconFlow requires thinking={type: enabled|disabled} but Claude Code
            # sends thinking={type: adaptive}. Start a local proxy to override it.
            sf_proxy_proc = None
            if effective_base_url and 'siliconflow' in effective_base_url.lower():
                sf_proxy_proc = self._ensure_siliconflow_proxy(effective_base_url)
                if sf_proxy_proc:
                    effective_base_url = 'http://localhost:8901/'
                    logger.info("Routing through SiliconFlow proxy at localhost:8901")

            # 构建 ClaudeCode CLI 命令
            # prompt 作为位置参数传递，不是 --prompt 选项
            cmd = [
                'claude',
                '--print',  # 非交互模式
                '--verbose',  # stream-json 需要 verbose
                '--output-format', 'stream-json',
                '--max-turns', '100',
                '--dangerously-skip-permissions',  # 跳过权限检查（沙箱环境）
            ]
            # 支持通过环境变量或 per-task 覆盖指定模型
            if effective_model:
                cmd.extend(['--model', effective_model])
            cmd.append(prompt)  # prompt 作为位置参数

            # 设置环境变量
            env = os.environ.copy()
            # OpenRouter mode: ANTHROPIC_API_KEY="" (empty) + ANTHROPIC_AUTH_TOKEN=<key>
            # Must always set ANTHROPIC_API_KEY (even empty) to prevent Claude Code
            # from falling back to default Anthropic auth.
            env['ANTHROPIC_API_KEY'] = effective_api_key  # may be "" for OpenRouter
            if effective_base_url:
                env['ANTHROPIC_BASE_URL'] = effective_base_url
            if task.llm_overrides:
                # When using per-task LLM override, explicitly control AUTH_TOKEN:
                # - Set it if the override provides one
                # - Clear it if the override doesn't (prevents leaking the global
                #   token to a different provider, e.g. MiniMax token to SiliconFlow)
                if effective_auth_token and 'ANTHROPIC_AUTH_TOKEN' in task.llm_overrides:
                    env['ANTHROPIC_AUTH_TOKEN'] = effective_auth_token
                else:
                    env.pop('ANTHROPIC_AUTH_TOKEN', None)
            elif effective_auth_token:
                env['ANTHROPIC_AUTH_TOKEN'] = effective_auth_token

            # STRICT MODE: worktree_dir 必须存在，不允许 fallback
            if task.worktree_dir:
                workspace_dir = task.worktree_dir
                # 验证 worktree 目录存在
                if not os.path.isdir(workspace_dir):
                    result.error = (
                        f"Worktree directory does not exist: {workspace_dir}. "
                        f"Multi-agent isolation requires worktree setup. "
                        f"Agent: {task.agent_id}"
                    )
                    logger.error(result.error)
                    self._send_result(task, result)
                    return
                logger.info(
                    f"Executing ClaudeCode in worktree {workspace_dir} "
                    f"(agent: {task.agent_id})"
                )
            else:
                # 没有指定 worktree_dir，使用默认 WORKSPACE_DIR（单 agent 模式）
                workspace_dir = WORKSPACE_DIR
                logger.info(
                    f"Executing ClaudeCode in default workspace {workspace_dir} "
                    f"(agent: {task.agent_id or 'default'}, no worktree)"
                )

            logger.info(f"Prompt: {prompt[:100]}...")

            # --- 重试循环：超时后自动重试，最多 max_retries 次 ---
            max_attempts = 1 + task.max_retries  # 首次 + 重试次数
            for attempt in range(1, max_attempts + 1):
                # 每次重试重置 result
                result = TaskResult(task_id=task.task_id, success=False)

                if attempt > 1:
                    logger.info(
                        f"Retrying task {task.task_id} (attempt {attempt}/{max_attempts}) "
                        f"after timeout..."
                    )
                    # 发布 SSE 事件通知前端正在重试
                    self._publish_sse_event(task, 'task_retry', {
                        'task_id': task.task_id,
                        'attempt': attempt,
                        'max_attempts': max_attempts,
                        'reason': 'timeout',
                    })

                # 执行命令（start_new_session 确保子进程在新进程组，方便超时时杀死整棵进程树）
                # 注意：不使用 text=True，以便 select+os.read 非阻塞读取 stdout
                process = subprocess.Popen(
                    cmd,
                    cwd=workspace_dir,
                    env=env,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    start_new_session=True,
                )

                # 逐行读取 stdout，实时发布 SSE 事件
                stdout_lines = []
                final_result = None
                read_start = time.time()
                # 用于非阻塞行读取的缓冲区
                _line_buf = ''

                try:
                    while True:
                        # 检查超时
                        if time.time() - read_start > task.timeout:
                            raise subprocess.TimeoutExpired(cmd, task.timeout)

                        # 检查进程是否退出
                        retcode = process.poll()

                        # 使用 select 实现非阻塞读取，避免 readline 永久阻塞
                        # 每 5 秒唤醒一次，确保超时检查有机会执行
                        ready, _, _ = select.select(
                            [process.stdout], [], [], 5.0
                        )
                        if ready:
                            chunk = os.read(process.stdout.fileno(), 8192)
                            if chunk:
                                text = chunk.decode('utf-8', errors='replace')
                                _line_buf += text
                                # 按行切割并处理完整行
                                while '\n' in _line_buf:
                                    line, _line_buf = _line_buf.split('\n', 1)
                                    line = line + '\n'
                                    stdout_lines.append(line)
                                    maybe_result = self._process_stream_line(
                                        task, line,
                                    )
                                    if maybe_result:
                                        final_result = maybe_result
                            elif retcode is not None:
                                # EOF + 进程退出：处理缓冲区残余
                                if _line_buf:
                                    stdout_lines.append(_line_buf)
                                    maybe_result = self._process_stream_line(
                                        task, _line_buf,
                                    )
                                    if maybe_result:
                                        final_result = maybe_result
                                break
                        elif retcode is not None:
                            # select 超时 + 进程已退出 → 不会有更多数据
                            if _line_buf:
                                stdout_lines.append(_line_buf)
                                maybe_result = self._process_stream_line(
                                    task, _line_buf,
                                )
                                if maybe_result:
                                    final_result = maybe_result
                            break

                    # 读取 stderr（进程已退出，不会阻塞；bytes 模式需 decode）
                    stderr_bytes = process.stderr.read() if process.stderr else b""
                    stderr = stderr_bytes.decode('utf-8', errors='replace') if stderr_bytes else ""
                    result.stdout = ''.join(stdout_lines)
                    result.stderr = stderr

                    if process.returncode == 0:
                        result.success = True
                        if final_result:
                            # 使用逐行解析时已捕获的 result
                            result.result = final_result
                            usage_data = final_result.get('usage', {})
                            total_cost = final_result.get('total_cost_usd') or final_result.get('cost_usd')
                            if total_cost is not None:
                                usage_data['total_cost_usd'] = float(total_cost)
                            duration_api = final_result.get('duration_api_ms')
                            if duration_api is not None:
                                usage_data['duration_api_ms'] = duration_api
                            num_turns = final_result.get('num_turns')
                            if num_turns is not None:
                                usage_data['num_turns'] = num_turns
                            result.usage = usage_data
                        else:
                            # Fallback: 事后解析（兼容非 stream-json 输出）
                            parsed = self._parse_stream_json(result.stdout)
                            result.result = parsed.get('result')
                            result.usage = parsed.get('usage', {})
                        logger.info(f"Task completed successfully (attempt {attempt})")
                    else:
                        result.error = f"ClaudeCode exited with code {process.returncode}"
                        if stderr:
                            result.error += f": {stderr[:500]}"
                        elif result.stdout:
                            result.error += f": {result.stdout[:500]}"
                        logger.error(f"Task failed: {result.error}")
                        logger.error(f"Full stderr: {stderr[:1000] if stderr else 'empty'}")
                        logger.error(f"Full stdout: {result.stdout[:1000] if result.stdout else 'empty'}")

                    # 非 timeout 场景（成功或非零退出），跳出重试循环
                    break

                except subprocess.TimeoutExpired:
                    logger.error(
                        f"Task {task.task_id} timed out after {task.timeout}s "
                        f"(attempt {attempt}/{max_attempts}), killing process..."
                    )

                    # Kill the process FIRST, then read remaining output.
                    process.kill()
                    try:
                        os.killpg(os.getpgid(process.pid), signal.SIGKILL)
                    except (ProcessLookupError, PermissionError, OSError):
                        pass
                    process.wait()

                    # Safely read any remaining buffered output (process is dead, bytes mode)
                    try:
                        result.stdout = ''.join(stdout_lines)
                        remaining = process.stdout.read() if process.stdout else b""
                        if remaining:
                            result.stdout += remaining.decode('utf-8', errors='replace')
                        stderr_bytes = process.stderr.read() if process.stderr else b""
                        result.stderr = stderr_bytes.decode('utf-8', errors='replace') if stderr_bytes else ""
                    except Exception as read_err:
                        logger.warning(f"Failed to read output after kill: {read_err}")

                    if result.stdout:
                        logger.info(f"Captured stdout after kill ({len(result.stdout)} chars)")
                    if result.stderr:
                        logger.info(f"Captured stderr after kill ({len(result.stderr)} chars)")

                    if attempt < max_attempts:
                        logger.info(
                            f"Will retry task {task.task_id} "
                            f"(attempt {attempt + 1}/{max_attempts})..."
                        )
                        # continue 到下一次 for 循环迭代
                        continue
                    else:
                        # 所有重试都已耗尽
                        result.error = (
                            f"Task timed out after {task.timeout}s "
                            f"(exhausted all {max_attempts} attempts)"
                        )
                        logger.error(result.error)

        except FileNotFoundError:
            result.error = "ClaudeCode CLI not found. Is it installed?"
            logger.error(result.error)
        except Exception as e:
            result.error = f"Unexpected error: {str(e)}"
            logger.exception(f"Task execution failed: {e}")

        finally:
            result.duration_ms = (time.time() - start_time) * 1000
            logger.info(f"Task {task.task_id} finished in {result.duration_ms:.0f}ms")

        # Preview 任务：Claude CLI 退出后其子进程（http server）也会退出，
        # 所以由 TaskAgent 自己启动一个独立的 HTTP server 守护进程。
        if task.is_preview and result.success:
            self._start_preview_server(task, result)
            # 通知等待中的 acceptance 任务：preview 已就绪
            self._preview_done.set()
            logger.info(f"[Coord] Preview server started, acceptance unblocked")

        # 发送结果
        self._send_result(task, result)

    def _start_preview_server(self, task: TaskRequest, result: TaskResult):
        """Run the start.sh script written by Claude as a daemon process.

        Claude CLI writes a start.sh script with the correct startup command
        for the project type. This method executes that script as a detached
        daemon that survives after TaskAgent exits.

        Falls back to a generic python3 http.server if no start.sh is found.

        Args:
            task: The preview task request
            result: The task result (may contain service_port info)
        """
        import re

        serve_dir = task.worktree_dir or WORKSPACE_DIR

        # Parse the port from Claude's output (if it reported one)
        port = 8081  # default
        if result.result:
            result_str = json.dumps(result.result) if isinstance(result.result, dict) else str(result.result)
            port_match = re.search(r'"service_port"\s*:\s*(\d+)', result_str)
            if port_match:
                port = int(port_match.group(1))

        # Kill any zombie listener on that port (orphaned socket from Claude CLI)
        try:
            subprocess.run(
                ["fuser", "-k", f"{port}/tcp"],
                capture_output=True, timeout=5,
            )
            time.sleep(0.5)
        except Exception:
            pass

        # Look for start.sh written by Claude
        start_script = os.path.join(serve_dir, "start.sh")
        if os.path.isfile(start_script):
            # Ensure it's executable
            os.chmod(start_script, 0o755)
            cmd = ["bash", start_script]
            logger.info(f"[Preview] Found start.sh, will execute: {start_script}")
        else:
            # Fallback: generic static file server
            logger.warning(
                f"[Preview] No start.sh found at {start_script}, "
                f"falling back to python3 http.server"
            )
            cmd = [
                "python3", "-m", "http.server",
                str(port), "--bind", "0.0.0.0",
                "--directory", serve_dir,
            ]

        # Redirect server stdout/stderr to a log file for debugging
        log_file_path = os.path.join(serve_dir, "preview_server.log")
        try:
            log_file = open(log_file_path, "w")
        except Exception:
            log_file = subprocess.DEVNULL

        # Start as a fully detached daemon process
        try:
            server_proc = subprocess.Popen(
                cmd,
                cwd=serve_dir,
                stdout=log_file,
                stderr=log_file,
                stdin=subprocess.DEVNULL,
                start_new_session=True,  # detach from TaskAgent process group
            )
            logger.info(
                f"[Preview] Started preview server on port {port} "
                f"(PID {server_proc.pid}, cmd={cmd})"
            )

            # Quick health check — wait a bit for the server to start
            time.sleep(3)
            if server_proc.poll() is not None:
                logger.error(
                    f"[Preview] Server exited immediately "
                    f"(code={server_proc.returncode})"
                )
                # Log the output for debugging
                try:
                    if hasattr(log_file, 'name'):
                        with open(log_file_path, 'r') as f:
                            logger.error(f"[Preview] Server log: {f.read()[:500]}")
                except Exception:
                    pass
                return

            # Verify it's actually serving
            import urllib.request
            try:
                resp = urllib.request.urlopen(
                    f"http://127.0.0.1:{port}/", timeout=5,
                )
                logger.info(
                    f"[Preview] Health check OK: HTTP {resp.status}"
                )
            except Exception as hc_err:
                logger.warning(f"[Preview] Health check failed: {hc_err}")

        except Exception as e:
            logger.error(f"[Preview] Failed to start preview server: {e}")
        finally:
            if hasattr(log_file, 'close') and log_file is not subprocess.DEVNULL:
                log_file.close()

    def _parse_stream_json(self, stdout: str) -> dict:
        """解析 ClaudeCode stream-json 输出。

        从 stream-json 中提取:
        - result: 最终结果
        - usage: token 用量（含 input_tokens, output_tokens, total_cost_usd, model）
        """
        lines = stdout.strip().split('\n')
        final_result = None
        usage = {}
        model = ''

        for line in lines:
            if not line.strip():
                continue
            try:
                msg = json.loads(line)
                msg_type = msg.get('type', '')

                # 从 system 消息捕获 model 信息
                if msg_type == 'system':
                    model = msg.get('model', '') or msg.get('modelId', '') or model

                # 捕获最终结果
                if msg_type == 'result':
                    final_result = msg
                    # result 消息中有精确的 cost 和 usage
                    result_usage = msg.get('usage', {})
                    if result_usage:
                        usage = result_usage
                    # 捕获 Claude Code 自己计算的总成本
                    total_cost = msg.get('total_cost_usd') or msg.get('cost_usd')
                    if total_cost is not None:
                        usage['total_cost_usd'] = float(total_cost)
                    # 捕获持续时间
                    duration_api = msg.get('duration_api_ms')
                    if duration_api is not None:
                        usage['duration_api_ms'] = duration_api
                    # 捕获 turns 数
                    num_turns = msg.get('num_turns')
                    if num_turns is not None:
                        usage['num_turns'] = num_turns

                # 兜底：从其他消息捕获 usage
                elif 'usage' in msg and not usage:
                    usage = msg.get('usage', {})

            except json.JSONDecodeError:
                continue

        # 填充 model 到 usage
        if model:
            usage['model'] = model

        # 确保 total_tokens 存在
        input_tokens = usage.get('input_tokens', 0)
        output_tokens = usage.get('output_tokens', 0)
        if input_tokens or output_tokens:
            usage.setdefault('total_tokens', input_tokens + output_tokens)

        # 如果没有解析到结果，返回原始输出
        if final_result is None:
            final_result = {
                'type': 'result',
                'result': stdout[-5000:] if len(stdout) > 5000 else stdout,
            }

        return {
            'result': final_result,
            'usage': usage,
        }

    def _execute_restart_preview(self, task: TaskRequest):
        """Restart preview server without invoking Claude CLI.

        This is a lightweight restart that reuses the existing start.sh
        script written by Claude in a previous round. Much faster than
        going through the full Claude CLI pipeline.

        Args:
            task: TaskRequest with task_type="restart_preview",
                  worktree_dir and preview_port set.
        """
        import urllib.request

        start_time = time.time()
        result = TaskResult(task_id=task.task_id, success=False)
        serve_dir = task.worktree_dir or WORKSPACE_DIR
        port = task.preview_port or 8081

        logger.info(
            f"[RestartPreview] Restarting preview in {serve_dir} "
            f"on port {port}"
        )

        try:
            # 1. Kill any existing process on the port
            try:
                subprocess.run(
                    ["fuser", "-k", f"{port}/tcp"],
                    capture_output=True, timeout=5,
                )
                time.sleep(0.5)
            except Exception:
                pass

            # 2. Find start command
            start_script = os.path.join(serve_dir, "start.sh")
            if os.path.isfile(start_script):
                os.chmod(start_script, 0o755)
                cmd = ["bash", start_script]
                logger.info(
                    f"[RestartPreview] Found start.sh: {start_script}"
                )
            else:
                logger.warning(
                    f"[RestartPreview] No start.sh, "
                    f"falling back to python3 http.server"
                )
                cmd = [
                    "python3", "-m", "http.server",
                    str(port), "--bind", "0.0.0.0",
                    "--directory", serve_dir,
                ]

            # 3. Start as daemon
            log_file_path = os.path.join(serve_dir, "preview_server.log")
            try:
                log_file = open(log_file_path, "w")
            except Exception:
                log_file = subprocess.DEVNULL

            try:
                server_proc = subprocess.Popen(
                    cmd,
                    cwd=serve_dir,
                    stdout=log_file,
                    stderr=log_file,
                    stdin=subprocess.DEVNULL,
                    start_new_session=True,
                )
                logger.info(
                    f"[RestartPreview] Started PID {server_proc.pid}"
                )

                # 4. Wait for server to be ready
                time.sleep(3)
                if server_proc.poll() is not None:
                    # Process exited immediately
                    try:
                        if hasattr(log_file, 'name'):
                            with open(log_file_path, 'r') as f:
                                result.error = f"Server exited immediately: {f.read()[:500]}"
                        else:
                            result.error = f"Server exited with code {server_proc.returncode}"
                    except Exception:
                        result.error = f"Server exited with code {server_proc.returncode}"
                    logger.error(f"[RestartPreview] {result.error}")
                else:
                    # 5. Health check
                    try:
                        resp = urllib.request.urlopen(
                            f"http://127.0.0.1:{port}/", timeout=5,
                        )
                        result.success = True
                        result.result = {
                            'type': 'restart_preview_result',
                            'service_port': port,
                            'success': True,
                        }
                        logger.info(
                            f"[RestartPreview] Health check OK: "
                            f"HTTP {resp.status}"
                        )
                    except Exception as hc_err:
                        # Server running but health check failed — still
                        # report success (server process started)
                        result.success = True
                        result.result = {
                            'type': 'restart_preview_result',
                            'service_port': port,
                            'success': True,
                            'health_check_warning': str(hc_err),
                        }
                        logger.warning(
                            f"[RestartPreview] Health check failed "
                            f"but process running: {hc_err}"
                        )
            finally:
                if hasattr(log_file, 'close') and log_file is not subprocess.DEVNULL:
                    log_file.close()

        except Exception as e:
            result.error = f"Restart preview failed: {e}"
            logger.exception(f"[RestartPreview] {result.error}")

        result.duration_ms = (time.time() - start_time) * 1000
        logger.info(
            f"[RestartPreview] Finished in {result.duration_ms:.0f}ms, "
            f"success={result.success}"
        )

        # 通知等待中的 acceptance 任务：preview 已就绪（无论成功与否）
        self._preview_done.set()
        logger.info(f"[Coord] Restart preview done, acceptance unblocked")

        self._send_result(task, result)

    def _execute_finalize_task(self, task: TaskRequest):
        """Execute finalize task: build frontend project + upload to S3.

        Runs inside the ECS container. Performs:
        - Phase 1: Detect package.json, npm install, npm run build, replace delivery with dist/
        - Phase 2: List delivery files, upload each to S3 via awscli

        Args:
            task: TaskRequest with task_type="finalize" and finalize_config set.
        """
        start_time = time.time()
        result = TaskResult(task_id=task.task_id, success=False)
        config = task.finalize_config or {}
        delivery_dir = config.get('delivery_dir', f'{WORKSPACE_DIR}/delivery')
        s3_bucket = config.get('s3_bucket', 'hivecore-media')
        s3_prefix = config.get('s3_prefix', '')

        logger.info(
            f"[FinalizeTask] Starting: delivery_dir={delivery_dir}, "
            f"s3_bucket={s3_bucket}, s3_prefix={s3_prefix}"
        )

        build_success = False
        files_list = []
        files_uploaded = {}

        try:
            # ── Phase 1: Build ──────────────────────────────────────
            build_success = self._finalize_build(delivery_dir)

            # ── Phase 2: S3 Upload ──────────────────────────────────
            files_list, files_uploaded = self._finalize_s3_upload(
                delivery_dir, s3_bucket, s3_prefix,
            )

            result.success = True
            result.result = {
                'type': 'finalize_result',
                'build_success': build_success,
                'files_list': files_list,
                'files_uploaded': files_uploaded,
                'files_count': len(files_list),
                'uploaded_count': len(files_uploaded),
            }

        except Exception as e:
            result.error = f"Finalize failed: {e}"
            logger.exception(f"[FinalizeTask] {result.error}")
            result.result = {
                'type': 'finalize_result',
                'build_success': build_success,
                'files_list': files_list,
                'files_uploaded': files_uploaded,
                'error': str(e),
            }

        result.duration_ms = (time.time() - start_time) * 1000
        logger.info(
            f"[FinalizeTask] Completed in {result.duration_ms:.0f}ms: "
            f"build={'OK' if build_success else 'SKIP/FAIL'}, "
            f"uploaded={len(files_uploaded)}/{len(files_list)} files"
        )

        self._send_result(task, result)

    def _finalize_build(self, delivery_dir: str) -> bool:
        """Phase 1: Build frontend project in delivery directory.

        Detects package.json with a build script, runs npm install + build,
        then replaces delivery root with built output.

        Args:
            delivery_dir: Path to delivery directory.

        Returns:
            True if build was executed and succeeded, False otherwise.
        """
        # Step 1: Check if package.json exists with a build script
        pkg_path = os.path.join(delivery_dir, 'package.json')
        if not os.path.isfile(pkg_path):
            logger.info("[FinalizeTask:Build] No package.json found, skipping build")
            return False

        try:
            with open(pkg_path, 'r') as f:
                pkg_content = f.read()
        except Exception as e:
            logger.warning(f"[FinalizeTask:Build] Failed to read package.json: {e}")
            return False

        if '"build"' not in pkg_content:
            logger.info("[FinalizeTask:Build] No build script in package.json, skipping")
            return False

        logger.info("[FinalizeTask:Build] Frontend project detected, running build...")

        # Step 2: npm install
        install_proc = subprocess.run(
            ["npm", "install", "--prefer-offline"],
            cwd=delivery_dir,
            capture_output=True,
            text=True,
            timeout=120,
        )
        if install_proc.returncode != 0:
            logger.warning(
                f"[FinalizeTask:Build] npm install failed: "
                f"{install_proc.stderr[:300]}"
            )
            return False

        logger.info("[FinalizeTask:Build] npm install completed")

        # Step 3: npm run build
        build_proc = subprocess.run(
            ["npm", "run", "build"],
            cwd=delivery_dir,
            capture_output=True,
            text=True,
            timeout=120,
        )
        if build_proc.returncode != 0:
            logger.warning(
                f"[FinalizeTask:Build] npm run build failed: "
                f"{build_proc.stderr[:500]}"
            )
            return False

        logger.info("[FinalizeTask:Build] npm run build completed")

        # Step 4: Check if dist/ was produced
        dist_dir = os.path.join(delivery_dir, 'dist')
        if not os.path.isdir(dist_dir):
            logger.warning("[FinalizeTask:Build] dist/ not found after build")
            return False

        # Step 5: Replace delivery root with built output
        cleanup_cmd = (
            f"cd {delivery_dir} && "
            f"rm -rf node_modules .vite .next .nuxt __pycache__ 2>/dev/null; "
            f"cp -rf dist/* . 2>/dev/null; "
            f"rm -rf dist 2>/dev/null; "
            f"rm -rf src/ public/ 2>/dev/null || true"
        )
        subprocess.run(
            cleanup_cmd,
            shell=True,
            cwd=delivery_dir,
            capture_output=True,
            timeout=30,
        )

        logger.info("[FinalizeTask:Build] Replaced delivery with built output")
        return True

    def _finalize_s3_upload(
        self,
        delivery_dir: str,
        s3_bucket: str,
        s3_prefix: str,
    ) -> tuple[list[str], dict[str, str]]:
        """Phase 2: List delivery files and upload to S3.

        Uses awscli directly (ECS Task Role provides credentials).

        Args:
            delivery_dir: Path to delivery directory.
            s3_bucket: S3 bucket name.
            s3_prefix: S3 key prefix.

        Returns:
            Tuple of (files_list, files_uploaded) where files_uploaded maps
            relative path to S3 key.
        """
        files_list = []
        files_uploaded = {}

        if not s3_prefix:
            logger.warning("[FinalizeTask:S3] No s3_prefix provided, skipping upload")
            return files_list, files_uploaded

        # List files in delivery directory
        # Paths are prefixed with "delivery/" to match the convention used
        # by AWSRuntimeWorkspace.list_files_async (paths relative to
        # /workspace, not relative to delivery_dir itself).
        delivery_prefix = os.path.basename(delivery_dir)  # "delivery"
        try:
            find_proc = subprocess.run(
                ["find", ".", "-type", "f", "-not", "-path", "*/node_modules/*",
                 "-not", "-path", "*/.git/*", "-not", "-path", "*/working/*",
                 "-not", "-name", "*.map"],
                cwd=delivery_dir,
                capture_output=True,
                text=True,
                timeout=30,
            )
            if find_proc.returncode == 0:
                for line in find_proc.stdout.strip().split('\n'):
                    line = line.strip()
                    if line and line.startswith('./'):
                        line = line[2:]  # Remove leading ./
                    if line:
                        # Prefix with "delivery/" for consistency with
                        # AWSRuntimeWorkspace path conventions
                        files_list.append(f"{delivery_prefix}/{line}")
        except Exception as e:
            logger.warning(f"[FinalizeTask:S3] Failed to list files: {e}")
            return files_list, files_uploaded

        logger.info(f"[FinalizeTask:S3] Found {len(files_list)} files to upload")

        # Upload each file to S3
        for rel_path in files_list:
            # rel_path is "delivery/foo.html"; local file is at delivery_dir/foo.html
            local_subpath = rel_path[len(delivery_prefix) + 1:]  # strip "delivery/"
            local_path = os.path.join(delivery_dir, local_subpath)
            s3_key = f"{s3_prefix}/{rel_path}"
            s3_uri = f"s3://{s3_bucket}/{s3_key}"

            try:
                upload_proc = subprocess.run(
                    ["aws", "s3", "cp", local_path, s3_uri, "--quiet"],
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                if upload_proc.returncode == 0:
                    files_uploaded[rel_path] = s3_key
                else:
                    logger.warning(
                        f"[FinalizeTask:S3] Failed to upload {rel_path}: "
                        f"{upload_proc.stderr[:200]}"
                    )
            except subprocess.TimeoutExpired:
                logger.warning(f"[FinalizeTask:S3] Upload timed out for {rel_path}")
            except Exception as e:
                logger.warning(f"[FinalizeTask:S3] Upload error for {rel_path}: {e}")

        logger.info(
            f"[FinalizeTask:S3] Uploaded {len(files_uploaded)}/{len(files_list)} files"
        )

        return files_list, files_uploaded

    def _execute_init_task(self, task: TaskRequest):
        """Execute container initialization task.

        Processes a list of init commands sequentially. Each command can be:
        - write_file: Write content to a file path
        - command: Run a shell command via subprocess

        If a critical step fails, remaining steps are skipped.
        Results are sent back via HTTP callback.

        Args:
            task: TaskRequest with task_type="init" and init_commands set.
        """
        import base64

        start_time = time.time()
        result = TaskResult(task_id=task.task_id, success=False)
        commands = task.init_commands or []

        logger.info(f"[InitTask] Starting {len(commands)} init steps")

        step_results = []
        failed_critical = False

        for i, cmd_spec in enumerate(commands):
            step = cmd_spec.get('step', f'step_{i}')
            critical = cmd_spec.get('critical', False)
            step_result = {'step': step, 'success': False}

            if failed_critical:
                step_result['skipped'] = True
                step_results.append(step_result)
                continue

            try:
                # write_file mode: write content to a file
                write_file = cmd_spec.get('write_file')
                if write_file:
                    file_path = write_file.get('path', '')
                    content = write_file.get('content', '')
                    encoding = write_file.get('encoding', 'utf-8')

                    # Ensure parent directory exists
                    parent_dir = os.path.dirname(file_path)
                    if parent_dir:
                        os.makedirs(parent_dir, exist_ok=True)

                    if encoding == 'base64':
                        file_bytes = base64.b64decode(content)
                        with open(file_path, 'wb') as f:
                            f.write(file_bytes)
                    else:
                        with open(file_path, 'w', encoding='utf-8') as f:
                            f.write(content)

                    step_result['success'] = True
                    logger.info(f"[InitTask] [{step}] Wrote file: {file_path}")

                # command mode: run shell command
                command = cmd_spec.get('command')
                if command:
                    timeout = cmd_spec.get('timeout', 120)
                    logger.info(f"[InitTask] [{step}] Running: {command[:120]}...")

                    proc = subprocess.run(
                        command,
                        shell=True,
                        timeout=timeout,
                        capture_output=True,
                        text=True,
                        cwd=WORKSPACE_DIR,
                    )

                    step_result['exit_code'] = proc.returncode
                    if proc.returncode == 0:
                        step_result['success'] = True
                        logger.info(f"[InitTask] [{step}] OK (exit 0)")
                    else:
                        step_result['error'] = proc.stderr[:500] or proc.stdout[:500]
                        logger.warning(
                            f"[InitTask] [{step}] Failed (exit {proc.returncode}): "
                            f"{step_result['error'][:200]}"
                        )

            except subprocess.TimeoutExpired:
                step_result['error'] = f"Timed out after {cmd_spec.get('timeout', 120)}s"
                logger.warning(f"[InitTask] [{step}] {step_result['error']}")
            except Exception as e:
                step_result['error'] = str(e)
                logger.warning(f"[InitTask] [{step}] Exception: {e}")

            step_results.append(step_result)

            # If critical step failed, abort remaining
            if critical and not step_result.get('success'):
                failed_critical = True
                logger.error(f"[InitTask] Critical step [{step}] failed, aborting remaining steps")

        # Determine overall success
        succeeded = sum(1 for s in step_results if s.get('success'))
        total = len(step_results)
        result.success = not failed_critical  # success as long as no critical failure
        result.result = {
            'type': 'init_result',
            'steps': step_results,
            'succeeded': succeeded,
            'total': total,
        }

        result.duration_ms = (time.time() - start_time) * 1000
        logger.info(
            f"[InitTask] Completed: {succeeded}/{total} steps succeeded "
            f"in {result.duration_ms:.0f}ms (overall={'OK' if result.success else 'FAILED'})"
        )

        self._send_result(task, result)

    def _send_result(self, task: TaskRequest, result: TaskResult):
        """发送结果"""
        result_dict = asdict(result)

        # 1. 存储到 Redis（备份，30 分钟过期）
        try:
            result_key = f"{RESULT_KEY_PREFIX}{task.task_id}"
            self.redis.setex(result_key, 1800, json.dumps(result_dict))
            logger.info(f"Result stored in Redis: {result_key}")
        except Exception as e:
            logger.warning(f"Failed to store result in Redis: {e}")

        # 2. HTTP 回调
        callback_data = {
            'task_id': task.task_id,
            'checkpoint_id': task.checkpoint_id,
            'execution_round_id': task.execution_round_id,
            'tool_call_id': task.tool_call.get('id', ''),
            'success': result.success,
            'result': result.result,
            'error': result.error,
            'duration_ms': result.duration_ms,
            'usage': result.usage,
            'is_acceptance': task.is_acceptance,
        }

        logger.info(f"Sending callback to: {task.callback_url}")

        if send_http_callback(task.callback_url, callback_data):
            logger.info(f"Callback sent successfully for task {task.task_id}")
        else:
            logger.error(f"Callback failed for task {task.task_id}")
            # 结果已存储在 Redis，后端可以轮询获取


def main():
    """入口函数"""
    # 检查必要的环境变量
    if not REDIS_URL:
        logger.error("REDIS_URL environment variable is required")
        sys.exit(1)

    if not PROJECT_ID or PROJECT_ID == 'default':
        logger.warning("PROJECT_ID not set, using 'default'")

    agent = TaskAgent()
    agent.run()


if __name__ == '__main__':
    main()
