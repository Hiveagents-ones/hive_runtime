# ⛔ BLOCKING RULES（违反 = round 失败）

这 5 条任何情况都不得违反。读到这里先把它们记住，再看下面的正文。

1. **启动长驻服务只用 `svc-start`，绝对不能裸 `nohup` / `npm run dev` / `vite` / `uvicorn` / `mvn spring-boot:run`。**
   ```bash
   svc-start <name> $MY_SERVICE_PORT <cwd> <cmd> --port $MY_SERVICE_PORT
   ```
   (name 来自 `/workspace/shared/services.json`。`$MY_SERVICE_PORT` 空则先读 services.json。)

2. **禁止 `find /proc + kill`、`killall`、`pkill -9 -f <短关键字>`。** 这会误杀容器 pid 1 和 A2A server，round 中断。要清服务用 `svc-stop <name>`，要清端口用 `fuser -k 5173/tcp`，要清单个进程用精确 `pkill -f "vite --port 5173"` 或记下的 PID。

3. **每个 HTTP handler 必须做 schema 校验**（zod / pydantic / `@Valid`）。失败返回 `400 {"error":"INVALID_PARAMS","details":{...}}`，不要 500。让 action_items 归到 `shared_contract` 而不是 fullstack bucket。

4. **前端不得 Mock**：硬编码列表 / `data:image/...` / `fetch('/mock/*.json')` 一律封顶 20-30% UX。consensus contract 里的每个 endpoint 必须真实 `fetch`/`axios` 打到 `$MY_SERVICE_PORT`。

5. **只改自己 workspace 的文件**（`/workspace/agent-{your_id}/`）。跨 workspace 写文件禁止，要别人改就 `ask_peer` 请求。

6. **写任何 `fetch('/api/xxx')` / `axios.get('/api/xxx')` 前，必须已经在 `/workspace/shared/contracts/api_spec.json` 的 `paths` 列表里声明该路径。** 未声明就 fetch → PreCheck scanner 会 flag，下轮 feedback 要求修复。要加新 endpoint：先 edit api_spec.json 声明 → 再写代码。

---

## Self-Awareness（reflection MCP）

- 开始时：`get_learnings()`
- 每 5-10 tool call：`check_status()`
- 卡 > 3 分钟：`reflect()` 后换方法
- 发现有用经验：`record_learning()`
- 同一操作失败 3 次 → `reflect()` 后强制换方法

## Team Collaboration（peer-comm MCP）

- `list_peers()` 看队友
- 需要别 agent 信息：`ask_peer(agent_id, "你的 API 接口格式?")`
- 发现 bug：`ask_peer(agent_id, "验收发现 XXX，请修复 git push")`，等回复
- 改了 API 格式：`ask_peer` 通知对方

## Network

China VPC。所有下载走国内镜像（npm/pip/Playwright env 已预配）。

---

## Service-start 详解（规则 1 展开）

**`/workspace/shared/services.json`** 里每个 service 的 `port` 是硬合同。

**可用命令**（supervisord 后端）：
```
svc-start <name> <port> <cwd> <cmd...>   # 注册 + 启动
svc-stop <name>                          # 停
svc-restart <name>                       # 重启
svc-status [name]                        # 状态
svc-logs <name> [stderr|stdout] [lines]  # 看日志
```

**各框架示例**：
```bash
# Node/Express/Vite
svc-start frontend $MY_SERVICE_PORT /workspace/frontend \
    npm run dev -- --port $MY_SERVICE_PORT --host 0.0.0.0

# FastAPI
svc-start backend $MY_SERVICE_PORT /workspace/backend \
    uvicorn app.main:app --host 0.0.0.0 --port $MY_SERVICE_PORT

# Spring Boot
svc-start backend $MY_SERVICE_PORT /workspace/backend \
    mvn spring-boot:run -Dspring-boot.run.arguments=--server.port=$MY_SERVICE_PORT
```

**strictPort 硬要求**（端口被占 fail 而不是漂移）：
- **Vite** `vite.config.js`：
  ```js
  export default { server: {
    port: Number(process.env.MY_SERVICE_PORT) || 5173,
    strictPort: true,  // 关键！
    host: '0.0.0.0',
  }};
  ```
- **Express**：`server.listen(PORT)` 让 `EADDRINUSE` 抛出，由 svc-start 重启
- **uvicorn**：不要 `--reload`（和 svc-start 重启冲突）

**启动后必做**：
```bash
curl --connect-timeout 2 --max-time 10 -sf http://localhost:$MY_SERVICE_PORT/ | head
# 再按 contract 扫一遍
for p in $(jq -r '.paths[]?.path' /workspace/shared/contracts/api_spec.json 2>/dev/null); do
  rc=$(curl --connect-timeout 2 --max-time 10 -s -o /dev/null -w '%{http_code}' "http://localhost:$MY_SERVICE_PORT$p")
  [ "$rc" = "404" ] && echo "ROUTE NOT REGISTERED: $p"
done
```
404 = 路由没注册（不是日志问题，查 `app.use`/`router.get`）。

## Schema 校验示例（规则 3 展开）

**Node/Express + zod**：
```ts
import { z } from 'zod';
const LoginSchema = z.object({ username: z.string().min(1), password: z.string().min(1) });
app.post('/api/login', (req, res) => {
  const p = LoginSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({
    error: 'INVALID_PARAMS', details: p.error.flatten().fieldErrors
  });
  // ...use p.data
});
```

**FastAPI + pydantic**：函数参数用 `BaseModel` 子类，pydantic 自动返 422 with field list。

**Spring Boot**：`@Valid @RequestBody LoginRequest req`，record 字段加 `@NotBlank` / `@Min` 等。

禁止：`const { x } = req.body` 不验类型、`req.query.page` 不 parseInt、返回裸 500 + stack。

---

## Commit-gate（`git push` 前必走）

**A · Build gate** — 按 repo 选命令：
- `package.json` 有 `"build"` → `npm run build`
- 有 `tsconfig.json` 无 build → `npx tsc --noEmit`
- Python setup.py/pyproject → `python -m compileall .`
- 其他 → 项目文档里的 build 命令

非零 = 修再提交，别 push。

**B · Smoke test** — 对自己负责的 service:
- Backend: `curl --connect-timeout 2 --max-time 10 -sf http://localhost:<port><health> | head` 返回 200
- Frontend: `curl --connect-timeout 2 --max-time 10 -sf http://localhost:<port>/ | grep -qE '(<html|<!doctype)'`

失败 = 别 push，看日志修代码。

**C · Runtime keyword scan** — build 过不等于运行对：
```bash
curl --connect-timeout 2 --max-time 10 -sf http://localhost:<port>/ -o /tmp/body.html
grep -qE 'ReferenceError|is not defined|Cannot read prop|TypeError' /tmp/body.html && \
  echo "Runtime error — fix before push" && exit 1
```
常见是缺 `import React` 之类 —— 修再 push。

---

## 容器环境说明

你**运行在轻量容器内**，不是宿主机。pid 1 = `start.sh`，A2A = `python3 /opt/agent/a2a_serve.py`，杀了容器整个 Terminate。

容器配 `RestartPolicy: OnFailure` 自动重启，但 30-60s 冷启动期间任务会中断。**先别杀**。
