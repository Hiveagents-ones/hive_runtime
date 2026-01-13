/**
 * Observability API Service
 *
 * Fetches execution progress, timeline events, and stats from observability endpoints.
 */

import apiClient from './client';

// ============ Types ============

export interface ObservabilityProjectStats {
  project_id: string;
  usage: {
    total_tokens: number;
    total_cost_usd: number;
    llm_calls: number;
  };
  executions: {
    total: number;
    completed: number;
    failed: number;
    success_rate: number;
    avg_duration_ms: number;
  };
  active_agents: string[];
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  event_type:
    // Agent 生命周期
    | 'agent_start'
    | 'agent_end'
    | 'llm_call'
    | 'task_status'
    // 验收流程
    | 'acceptance_start'
    | 'acceptance_end'
    | 'acceptance_step'
    | 'acceptance_check'
    // 思考与推理
    | 'thinking'
    | 'tool_call_start'
    | 'tool_call_end'
    // 任务图
    | 'task_graph_built'
    | 'node_status_change'
    // 协作
    | 'collaboration_message'
    | 'artifact_shared'
    // 轮次
    | 'round_start'
    | 'round_end'
    | 'round_feedback';
  agentscope_project_id: string;
  agentscope_agent_id?: string;
  node_id?: string;
  message: string;
  metadata: Record<string, unknown>;
}

export interface ObservabilityExecutionRecord {
  id: string;
  start_time: string;
  end_time?: string;
  duration_ms?: number;
  status: 'running' | 'completed' | 'failed';
  agent_name: string;
  content?: string;
  error_message?: string;
  llm_calls: number;
  total_tokens: number;
  total_cost_usd: number;
}

/** Simplified agent event from timeline data */
export interface TimelineAgentEvent {
  agentName: string;
  eventType: 'agent_started' | 'agent_completed';
  message: string;
  timestamp: string;
}

// ============ API Functions ============

/**
 * Get project observability stats
 */
export async function getProjectStats(projectId: number): Promise<ObservabilityProjectStats> {
  const response = await apiClient.get(`/observability/project/${projectId}/stats/`);
  return response.data;
}

/**
 * Get timeline events for a project
 */
export async function getTimelineEvents(projectId: string, limit?: number): Promise<{ results: TimelineEvent[]; count: number }> {
  const params = limit ? { agentscope_project_id: projectId, limit } : { agentscope_project_id: projectId };
  const response = await apiClient.get('/observability/timeline/', { params });
  return response.data;
}

/**
 * Get execution records for a project
 */
export async function getExecutionRecords(projectId: string): Promise<ObservabilityExecutionRecord[]> {
  const response = await apiClient.get('/observability/executions/', {
    params: { agentscope_project_id: projectId }
  });
  return response.data;
}

/**
 * Subscribe to observability stream (SSE)
 */
export function subscribeToObservabilityStream(
  projectId: string,
  callbacks: {
    onMessage?: (event: MessageEvent) => void;
    onError?: (error: Event) => void;
    onOpen?: () => void;
  }
): () => void {
  const eventSource = new EventSource(
    `${apiClient.defaults.baseURL}/observability/stream/?agentscope_project_id=${projectId}`
  );

  if (callbacks.onOpen) {
    eventSource.onopen = callbacks.onOpen;
  }
  if (callbacks.onMessage) {
    eventSource.onmessage = callbacks.onMessage;
  }
  if (callbacks.onError) {
    eventSource.onerror = callbacks.onError;
  }

  // Return cleanup function
  return () => {
    eventSource.close();
  };
}

/**
 * Convert Timeline events to Agent events for WorkPreview
 * Returns Partial<AgentEvent> to allow optional properties
 */
export function timelineToAgentEvents(timelineEvents: TimelineEvent[]): Array<{
  executionRoundId?: string;
  agentName: string;
  task: string;
  output?: string;
  error?: string;
  durationMs?: number;
  tokensUsed?: number;
  eventType?: 'agent_started' | 'agent_completed' | 'agent_error';
  message?: string;
  timestamp?: string;
}> {
  return timelineEvents
    .filter(e => e.event_type === 'agent_start' || e.event_type === 'agent_end')
    .map(e => ({
      executionRoundId: e.agentscope_project_id,
      agentName: e.metadata?.agent_name as string || e.agentscope_agent_id || 'Unknown',
      task: e.message || e.metadata?.task as string || 'Processing',
      eventType: e.event_type === 'agent_start' ? 'agent_started' : 'agent_completed',
      message: e.message || e.metadata?.agent_name as string || '',
      timestamp: e.timestamp
    }));
}
