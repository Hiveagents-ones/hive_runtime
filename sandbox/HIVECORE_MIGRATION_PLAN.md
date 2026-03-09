# HiveCore 迁移到 Django Backend 计划

> **目标**: 将 HiveCore (`agentscope/ones/`) 的能力迁移到 Django Backend，替代 Sandbox (`agentscope/scripts/`)
>
> **创建时间**: 2026-01-06
>
> **状态**: ✅ 完成 (2026-01-06)

---

## 一、执行摘要

### 1.1 原始架构

```
┌─────────────────┐
│  Django Backend │
│  (runner.py)    │
└────────┬────────┘
         │ 调用
         ▼
┌─────────────────────────────┐
│  Sandbox (agentscope/scripts/)│
│  - _execution.py            │
│  - _spec.py                 │
│  - _runtime.py              │
└─────────────────────────────┘
```

### 1.2 当前架构 ✅

```
┌─────────────────┐
│  Django Backend │
│  (runner.py)    │
└────────┬────────┘
         │ 调用
         ▼
┌─────────────────────────────┐
│  HiveCore (agentscope/ones/) │  ← 唯一执行模式
│  - ExecutionLoop            │
│  - AssistantOrchestrator    │
│  - TaskGraphBuilder         │
│  - AcceptanceAgent          │
│  - SpecialistReActAgent     │
└─────────────────────────────┘
```

### 1.3 迁移结果

**✅ Sandbox 模式已完全废弃，Backend 仅使用 HiveCore 执行。**

---

## 二、完成状态

### 阶段完成情况

| 阶段 | 状态 | 完成时间 |
|------|------|----------|
| **P0** | ✅ 完成 | 2026-01-06 |
| **P1** | ✅ 完成 | 2026-01-06 |
| **废弃 Sandbox** | ✅ 完成 | 2026-01-06 |

---

## 三、代码变更总结

### 删除的文件 (2个)

| 文件 | 原始行数 | 说明 |
|------|----------|------|
| `execution/sharding_runner.py` | 887 行 | Task sharding 同步包装器 |
| `execution/orchestration.py` | 223 行 | Celery 工作流编排 |

### 修改的文件 (6个)

| 文件 | 删除行数 | 主要变更 |
|------|----------|----------|
| `execution/runner.py` | -311 行 | 移除 Sandbox 路径，仅保留 HiveCore |
| `execution/tasks.py` | -668 行 | 移除 task sharding 相关 Celery 任务 |
| `execution/views.py` | -20 行 | 移除 `use_task_sharding` 检查 |
| `execution/serializers.py` | -5 行 | 移除 `use_task_sharding` 字段 |
| `execution/models.py` | -30 行 | 移除 `use_task_sharding` 相关方法 |
| `backend/settings.py` | -5 行 | 移除 `USE_HIVECORE_EXECUTOR` 配置 |

### 新增的文件 (12个)

| 文件 | 行数 | 说明 |
|------|------|------|
| `execution/adapters/__init__.py` | 16 | 适配器模块入口 |
| `execution/adapters/intent.py` | 136 | IntentRequest 适配器 |
| `execution/adapters/memory.py` | 149 | ProjectMemory 适配器 |
| `execution/adapters/report.py` | 162 | ExecutionReport 适配器 |
| `execution/adapters/acceptance.py` | 310 | AcceptanceAgent 适配器 (P1) |
| `execution/adapters/selection.py` | 366 | Agent Selection 适配器 (P1) |
| `execution/adapters/taskgraph.py` | 388 | TaskGraph 适配器 (P1) |
| `execution/services/__init__.py` | 5 | 服务模块入口 |
| `execution/services/agent_sync.py` | 320 | Agent 同步服务 (P1) |
| `execution/hivecore_runner.py` | 458 | HiveCore Runner 主类 (P0) |
| `execution/P1_IMPLEMENTATION.md` | 556 | P1 实施文档 |
| `execution/tests/test_p1_imports.py` | 117 | P1 导入测试 |

---

## 四、当前执行流程

```
用户请求 (需求)
    │
    ▼
┌─────────────────────┐
│  API: /projects/{id}/execute/  │
└─────────┬───────────┘
          │
          ▼
┌─────────────────────────────┐
│  Celery: execute_project_task│
└─────────┬───────────────────┘
          │
          ▼
┌─────────────────────────────┐
│  runner.run_execution_for_api│
└─────────┬───────────────────┘
          │
          ▼
┌─────────────────────────────┐
│  HiveCoreRunner.run()        │
│  ├─ AssistantOrchestrator    │ (Agent 选择)
│  ├─ ExecutionLoop           │ (执行循环)
│  ├─ AcceptanceAgent         │ (验收)
│  └─ TaskGraphBuilder        │ (依赖编排)
└─────────────────────────────┘
```

---

## 五、遗留说明

### 保留的 `_llm_utils` 引用

Backend 中仍保留以下 2 处对 `agentscope.scripts._llm_utils` 的引用：

```python
# execution/hivecore_runner.py:170
from agentscope.scripts._llm_utils import initialize_llm

# execution/suggest_agents.py:178
from agentscope.scripts._llm_utils import initialize_llm
```

**说明**: `initialize_llm` 是 **LLM 工具函数**，不是 Sandbox 执行模式的特有部分。它是 AgentScope 框架的通用工具，用于初始化 LLM 模型配置，HiveCore 也依赖此函数。

**已移除的 Sandbox 模块**:
- ❌ `_execution.py` - Sandbox 执行循环
- ❌ `_spec.py` - 需求解析
- ❌ `_runtime.py` - 运行时环境
- ❌ `_aws_runtime.py` - AWS 运行时
- ❌ `_multi_agent.py` - 多 Agent 协作
- ❌ `_agent_roles.py` - Agent 角色分配

---

## 六、验收标准

### P0 验收 ✅
- [x] HiveCore Runner 可以执行简单需求
- [x] SSE 进度更新正常
- [x] ExecutionRound 记录正确
- [x] Token/Cost 统计准确
- [x] 配置切换功能实现 (现已移除，HiveCore 为唯一模式)

### P1 验收 ✅
- [x] Agent Selection 正常工作
- [x] TaskGraph 正确执行依赖
- [x] AcceptanceAgent 验收通过
- [x] Backend Agent 同步服务
- [x] 所有导入测试通过

### Sandbox 废弃验收 ✅
- [x] `agentscope.scripts._execution` 无引用
- [x] `agentscope.scripts._spec` 无引用
- [x] `agentscope.scripts._runtime` 无引用
- [x] `agentscope.scripts._aws_runtime` 无引用
- [x] `agentscope.scripts._multi_agent` 无引用
- [x] `USE_HIVECORE_EXECUTOR` 配置已移除
- [x] `sharding_runner.py` 已删除
- [x] `orchestration.py` 已删除
- [x] Python 语法检查通过

---

**最后更新**: 2026-01-06
**状态**: ✅ 迁移完成，Sandbox 模式已完全废弃
