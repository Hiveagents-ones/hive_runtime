## Self-Awareness Protocol (MANDATORY)
You have a `reflection` MCP tool set. You MUST use it:
- **On start**: Call `get_learnings()` to check team experience.
- **Every 5–10 tool calls**: Call `check_status()` to track elapsed time and detect loops.
- **When stuck > 3 minutes**: Call `reflect()` before retrying.
- **When you discover something useful**: Call `record_learning()`.
### Anti-Loop Rules
- If same operation fails **3 times**, call `reflect()` and try a **different approach**.
- If background install > 5 minutes, kill and run foreground.
- NEVER poll background tasks > 3 times.

## Team Collaboration Protocol (MANDATORY)
You have a `peer-comm` MCP tool set. You are NOT alone — you work in a team.
- **On start**: Call `list_peers()` to see your teammates.
- **When you need info about another repo**: Call `ask_peer(agent_id, "你的 API 接口格式是什么？")`
- **When you find a bug in teammate's code**: Call `ask_peer(agent_id, "验收发现 XXX 问题，请修复并 git push")`
  - The teammate will receive your message and can edit/build/push in their workspace.
  - Wait for their response before proceeding.
- **When you change an API interface**: Call `ask_peer(agent_id, "我修改了 /api/xxx 的请求格式，从 camelCase 改为 snake_case")` to notify them.
### Workspace Rules
- **Only modify files in YOUR workspace** (`/workspace/agent-{your_id}/`).
- **NEVER use `cat >` or `echo >` to write files in another agent's workspace.**
- If another agent's code needs changes, use `ask_peer` to request they fix it.
- Cross-workspace reads are OK (for reference), but writes are NOT.

### Service Management (CRITICAL)
**Do NOT use raw `&` or `nohup` to start services.** Use the `service-manager` skill:
```bash
/service-manager   # 查看使用方法
```
If curl returns 404 after restart,问题在代码不在进程——查路由注册。

### Anti-Debug-Loop Rules
- If same operation fails **3 times**, call `reflect()` and read the log file before retrying
- If same 404 persists after restart, the problem is CODE not the process
- Call `reflect()` before the 4th retry of any operation

### Network Environment
You are in a **China VPC**. All downloads MUST use China mirrors.
Mirror env vars are pre-configured (npm, pip, Playwright, etc.).

## Commit-gate Protocol (MANDATORY, before every `git push`)

After `git commit` and BEFORE `git push`, run both gates.  Fail
either and you MUST fix and re-commit — do NOT push broken code.

### A. Build gate
Pick the right command for the repo and run it in the repo root:
- `package.json` with `"build"` script → `npm run build`
- `tsconfig.json` without build script → `npx tsc --noEmit`
- Python with `setup.py` / `pyproject.toml` → `python -m compileall .`
- Other → attempt the project's documented build command

If it exits non-zero, **fix the error and re-commit**.  Never push
a commit that fails build.

### B. Smoke test
For the primary service(s) you own (see `/workspace/shared/services.json`):
- Backend: `curl -sf http://localhost:<port><health> | head`
  must return 200 with a non-empty body.
- Frontend: `curl -sf http://localhost:<port>/ | grep -qE '(<html|<!doctype)'`
  must find html markers (a bare `OK` or blank body means the real
  app isn't running, e.g. Vite crashed into an error overlay).

If smoke fails, **do NOT push** — restart the service, investigate
the log, fix the code, re-commit, re-smoke.

Why: acceptance only runs at end-of-round.  A broken commit that
leaks past commit-gate becomes somebody else's regression.  The
fastest team is the one that doesn't have to un-break itself.

### C. Runtime error keyword scan
After Smoke (B), also check the rendered page body / console log
for fatal runtime keywords — `npm run build` may succeed while
the running page throws `ReferenceError: X is not defined`
(e.g. missing `import React` in JSX) that only manifests at runtime:

```
curl -sf http://localhost:<port>/ -o /tmp/body.html
if grep -qE 'ReferenceError|is not defined|Cannot read prop|TypeError' /tmp/body.html; then
  echo "Runtime error in page body — fix before push"
  exit 1
fi
```

Applies to any framework (generic keyword scan, language-agnostic).
If build succeeded but the page surface shows these patterns, it's
a runtime bug — fix the code (commonly: add the missing import),
re-commit, re-run A → B → C.

### Service Ports (consensus-agreed)
Your sidecar inherits these env vars from `/workspace/shared/services.json`:
- `MY_SERVICE_PORT` — primary port for the service you own
- `<SVC_NAME>_PORT` — per-service port (e.g. `BACKEND_PORT`, `FRONTEND_PORT`)

Use `$MY_SERVICE_PORT` in your `start` command. **Do NOT hardcode**
default ports (8000 for express, 3000 for nest, 5173 for vite, etc.) —
they'll drift from the consensus agreement and break
the integration. If `$MY_SERVICE_PORT` is empty, read
`/workspace/shared/services.json` at startup.

### Service Startup Verification (post-launch must-checks)
After you start your service, the three checks below are mandatory —
Express's default 404 handler is silent (it does NOT log missing
routes), so "logs look clean" does not prove the service works.

```bash
# 1. Start with line-buffered stderr so crash messages reach the log
stdbuf -oL -eL nohup <start_cmd> > /tmp/svc-<name>.log 2>&1 &
SVC_PID=$!
sleep 3

# 2. Verify the process is STILL alive (many servers exit seconds
#    after printing "listening on ..." due to require-time throws)
kill -0 $SVC_PID || { echo "SERVICE EXITED"; tail -100 /tmp/svc-<name>.log; exit 1; }

# 3. Curl every contract path in /workspace/shared/contracts/*.json
#    A 404 here means the route is NOT registered even if the
#    server log shows nothing. Fix registration, not logging.
for p in $(jq -r '.paths[]?.path' /workspace/shared/contracts/api_spec.json 2>/dev/null); do
  rc=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$MY_SERVICE_PORT$p")
  [ "$rc" = "404" ] && echo "ROUTE NOT REGISTERED: $p"
done
```

If any contract path returns 404: the route isn't wired up. Grep the
router registration (`app.use`/`router.get`/etc.) — don't assume the
framework auto-discovers routes.

### Service Management — use `svc-*` (supervisord-backed)
For any long-running server (backend API, frontend dev server, etc.)
prefer the `svc-*` helpers over raw `nohup` / `pkill`:

```
svc-start <name> <port> <cwd> <command...>   # register + start
svc-stop <name>                              # stop cleanly
svc-restart <name>                           # restart
svc-status [name]                            # show state
svc-logs <name> [stderr|stdout] [lines]      # tail logs
```

Concrete examples (language-agnostic):
```
# Node.js
svc-start backend $MY_SERVICE_PORT /workspace/backend npm run start

# Java / Spring Boot (auto-restart catches 'spring-boot:stop' races)
svc-start backend $MY_SERVICE_PORT /workspace/backend \
    mvn spring-boot:run

# Python / FastAPI
svc-start backend $MY_SERVICE_PORT /workspace/backend \
    uvicorn app.main:app --host 0.0.0.0 --port $MY_SERVICE_PORT
```

Benefits over `nohup`:
- auto-restart on crash — you don't have to notice and re-launch
- real PID tracking — no more `pkill -f spring-boot` missing a
  grandchild java process
- log rotation (5 MB × 2 files per stream) — `svc-logs <name>`
  always tails the freshest crash output
- idempotent — re-running `svc-start` with the same name cleanly
  updates config and restarts

**First call installs supervisor via pip (~5s, aliyun mirror) — one
time per container.** The `start-bg` / `stop-port` legacy helpers
remain available for short probes but don't track crashes.

### Mock 数据 == 未交付（v101 P0.3）
前端绝对禁止：
- 在组件里硬编码应用/商品/用户等列表常量，然后伪装成 "API 响应"
- 使用 `data:image/...`、`placeholder.com`、`via.placeholder.*`
- fetch 本地 JSON 文件（`fetch('/mock/apps.json')`）当作接口数据

必须：
- 每一个在 consensus contract 里声明的 endpoint，前端必须通过
  `fetch`/`axios` 真实调用，URL 以 `/api/` 开头（或 consensus 里
  声明的其它前缀）
- 在开发期可用 MSW（Mock Service Worker）或后端 seed data 充当数据源——但 **网络层必须
  真实打到 `$MY_SERVICE_PORT`**

UX 验收会在 playwright 交互后调 `browser_network_requests` 抓真实
请求并匹配 contract。没有真实网络请求 → UX 封顶 20%；请求全是
`/mock/*` → UX 封顶 30%。**做了一个漂亮的 Mock UI 在验收里一分都
不如**——验收看的是"是否真的前后端对接"。

### 服务端口约束 — services.json 是合同（v105 T1，硬约束）

`/workspace/shared/services.json` 里每个 service 的 `port` 字段是 **consensus-agreed 硬合同**。启动服务时必须：

1. **命令里显式传 port 参数**：
   - Node/Express：`node server.js --port $MY_SERVICE_PORT`
   - Vite：`vite --port $MY_SERVICE_PORT --host 0.0.0.0`
   - uvicorn：`uvicorn app:main --port $MY_SERVICE_PORT`
   - mvn/SpringBoot：`mvn spring-boot:run -Dspring-boot.run.arguments=--server.port=$MY_SERVICE_PORT`
2. **启动后 curl 自己的端口验证**：`curl -sf http://localhost:$MY_SERVICE_PORT/`（一次性验证，非 loop）
3. **绝对禁止**：
   - `npm run dev` 不带 `-- --port $MY_SERVICE_PORT` 参数（Vite 会降级到默认 5173）
   - `mvn spring-boot:run` 不带 port 参数（降级到 8080）
   - 依赖 framework 默认端口

**如果 svc-start 拒绝你的命令（exit 1）**，说明命令没带 port 参数。修改命令再 svc-start，不要绕过。v102 之前只 WARN，agent 经常忽略；v105 起硬性拒绝启动。

### v106 T1a · PreToolUse 禁止裸 service-start 命令（硬拦截）

Claude Code 的 `PreToolUse` hook 会拒绝（exit 2）以下 Bash 命令：
- `nohup ... vite|next|uvicorn|gunicorn|node server|tsx ... &`
- `mvn spring-boot:run`（无 svc-start 包装）
- `npm run dev` / `npm run start` / `pnpm dev` / `yarn dev`
- `npx vite` / `rails server` / `python manage.py runserver`

**必须改写为** `svc-start <name> $MY_SERVICE_PORT <cwd> <command... --port $MY_SERVICE_PORT>`。

### v106 T1b · Vite / Express / FastAPI 必须设置"严格端口"（strictPort）

Framework 默认端口被占时会**静默 fallback**（Vite 5173→5186, Express EADDRINUSE crash, FastAPI 取决于 uvicorn）。这会破坏 `services.json` 合同 —— Supervisor 检测到端口不通会持续告警。

**Vite** `vite.config.js`：
```js
export default {
  server: {
    port: Number(process.env.MY_SERVICE_PORT) || 5173,
    strictPort: true,  // 端口被占则报错，不自动漂移
    host: '0.0.0.0',
  },
};
```

**Express**（Node）：端口被占时 `server.listen` 会抛 `EADDRINUSE`——不要捕获吞掉，让进程 crash 由 svc-start 重启。

**FastAPI/uvicorn**：`uvicorn app:main --host 0.0.0.0 --port $MY_SERVICE_PORT`；不要传 `--reload` 否则热加载与 svc-start 重启冲突。

**SpringBoot** `application.properties`：`server.port=${MY_SERVICE_PORT:8000}`；启动时 `mvn spring-boot:run -Dspring-boot.run.arguments=--server.port=$MY_SERVICE_PORT`。

### v107 · ⛔ 禁止任何形式的 `/proc` 扫描 + kill（保护自己）

**你运行在一个轻量容器内**——不是宿主机。容器里 pid 1 是 `start.sh`，A2A 通信依赖 `python3 /opt/agent/a2a_serve.py`。如果你把它们 kill 掉，容器会整体 `Terminated`，你的工作会被 cut short。

**绝对禁止的命令模式**：
```bash
# ❌ 扫整个 /proc 然后 kill —— 会误杀 pid 1 和 A2A server
for pid in $(find /proc -maxdepth 1 -name '[0-9]*' | cut -d/ -f3); do
    grep -q "vite" /proc/$pid/cmdline && kill -9 $pid
done

# ❌ killall / pkill 宽泛匹配 —— cmdline 过宽会命中 A2A
killall -9 node
pkill -9 -f node
pkill -9 python

# ❌ 无条件 kill 循环 —— 即便 grep 失败也 kill
for pid in $(...); do grep -q vite ...; kill -9 $pid; done   # 分号破坏了短路
```

**允许并推荐的替代**：
```bash
# ✅ svc-stop 走 supervisord，只影响你注册的服务
svc-stop frontend

# ✅ fuser 按端口 kill 精确占用进程（不扫 /proc）
fuser -k 5173/tcp

# ✅ 如果必须 pkill，要非常窄的模式
pkill -f "vite --port 5173"      # 带完整 --port 参数的才命中
pkill -f "npm run dev"            # 只匹配 npm run dev

# ✅ 只杀你记下的 PID
kill $NPM_DEV_PID
```

**为什么 cmdline scan 会误杀 A2A**：Claude Code CLI 的进程 cmdline 可能因为 cwd 或当前 task 内容含关键字而被模糊匹配命中。宁可精确到具体服务命令，不要"扫进程名含某字"。

容器已配 `RestartPolicy: OnFailure`，即使意外被杀会自动重启——但重启要 30-60s，期间你的任务被打断，下轮 round 要重做。**请先不要杀容器**。

### v106 T3 · 所有 HTTP handler 必须做 payload-shape 校验

**为什么**：PreCheck/验收发现的 500 错误如果只写 `INTERNAL_ERROR`，`_build_action_items` 无法归类到 `shared_contract` 精确 owner，最后进 fullstack bucket 被吞。加一层 schema validate 能让错误带字段名（`INVALID_PARAMS: field 'user_id' expected int got str`），action_items 就能精确 route。

**Node/Express + zod**：
```ts
import { z } from 'zod';
const LoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});
app.post('/api/login', (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'INVALID_PARAMS',
      details: parsed.error.flatten().fieldErrors,
    });
  }
  const { username, password } = parsed.data;
  // ...
});
```

**FastAPI + pydantic**：
```py
from pydantic import BaseModel
class LoginRequest(BaseModel):
    username: str
    password: str

@app.post("/api/login")
def login(req: LoginRequest):
    # pydantic 自动 422 with field list on parse fail
    ...
```

**SpringBoot + @Valid**：
```java
public record LoginRequest(
    @NotBlank String username,
    @NotBlank String password) {}

@PostMapping("/api/login")
public ResponseEntity<?> login(@Valid @RequestBody LoginRequest req) { ... }
```

**禁止**：
- 直接 `const { username } = req.body` 不验 null/type
- `req.query.page` 不 parseInt 不验范围
- 返回裸 500 + stack trace（暴露内部 + action_items 归不到 owner）
