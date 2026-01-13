/**
 * Execution API - Project execution and real-time progress
 */

import apiClient from './client';

// ============ Types ============

export interface ExecutionRound {
  id: string;
  project: number;
  projectName: string;
  roundNumber: number;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  startedAt: string | null;
  completedAt: string | null;
  durationSeconds: number | null;
  celeryTaskId: string;
  requirementText: string;
  options: ExecutionOptions;
  summary: string;
  errorMessage: string;
  totalTokens: number;
  totalCostUsd: number;
  totalLlmCalls: number;
  progress: ExecutionProgress | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionProgress {
  currentPhase: string;
  currentAgent: string;
  currentTask: string;
  progressPercent: number;
  completedTasks: number;
  totalTasks: number;
  completedRequirements: number;
  totalRequirements: number;
  lastEvent: string;
  lastEventData: Record<string, unknown>;
  updatedAt: string;
}

export interface ExecutionOptions {
  maxRounds?: number;
  parallel?: boolean;
  prMode?: boolean;
  skipValidation?: boolean;
  editMode?: boolean;
}

export interface ExecutionStartRequest {
  requirement: string;
  maxRounds?: number;
  parallel?: boolean;
  prMode?: boolean;
  skipValidation?: boolean;
  editMode?: boolean;
}

export interface ExecutionStartResponse {
  executionRoundId: string;
  taskId: string;
  status: 'started';
  roundNumber: number;
}

export interface ExecutionStatus {
  id: string;
  status: string;
  roundNumber: number;
  startedAt: string | null;
  completedAt: string | null;
  durationSeconds: number | null;
  summary: string;
  errorMessage: string;
  usage: {
    totalTokens: number;
    totalCostUsd: number;
    totalLlmCalls: number;
  };
  progress: ExecutionProgress | null;
}

export interface AgentSelectionDecision {
  id: number;
  agent: number;
  agentName: string;
  sBaseScore: number;
  requirementFitScore: number;
  totalScore: number;
  scoringBreakdown: Record<string, unknown>;
  reasons: string;
  roleAssigned: string;
  selectionOrder: number;
  createdAt: string;
}

export interface ExecutionArtifact {
  id: string;
  executionRound: string;
  artifactType: 'code' | 'config' | 'document' | 'test' | 'style' | 'asset' | 'other';
  filePath: string;
  fileName: string;
  language: string;
  content?: string;
  contentHash: string;
  sizeBytes: number;
  s3Key: string;
  storageType: 's3' | 'database';
  downloadUrl: string | null;
  generatedByAgent: number | null;
  generatedByAgentName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionArtifactListItem {
  id: string;
  artifactType: 'code' | 'config' | 'document' | 'test' | 'style' | 'asset' | 'other';
  filePath: string;
  fileName: string;
  language: string;
  sizeBytes: number;
  storageType: 's3' | 'database';
  downloadUrl: string | null;
  createdAt: string;
}

export interface ArtifactContentResponse {
  id: string;
  filePath: string;
  content: string;
  contentHash: string;
  sizeBytes: number;
}

export interface ArtifactDownloadUrlResponse {
  id: string;
  filePath: string;
  downloadUrl: string | null;
  expiresIn?: number;
  storageType: 's3' | 'database';
  message?: string;
}

export interface ExecutionLog {
  id: number;
  level: 'debug' | 'info' | 'warning' | 'error';
  message: string;
  metadata: Record<string, unknown>;
  agent: number | null;
  agentName: string | null;
  source: string;
  timestamp: string;
}

// ============ SSE Event Types ============

export type SSEEventType =
  | 'connected'
  | 'execution_started'
  | 'execution_progress'
  | 'execution_completed'
  | 'execution_failed'
  | 'execution_cancelled'
  | 'agent_started'
  | 'agent_completed'
  | 'agent_error'
  | 'artifact_created'
  | 'status_change'
  | 'heartbeat'
  | 'error';

export interface SSEEvent<T = unknown> {
  type: SSEEventType;
  data: T;
}

export interface ExecutionProgressEvent {
  executionRoundId: string;
  status: string;
  phase: string;
  currentAgent: string;
  currentTask: string;
  progressPercent: number;
  completedTasks: number;
  totalTasks: number;
  message: string;
}

export interface AgentEvent {
  executionRoundId: string;
  agentName: string;
  task: string;
  output?: string;
  error?: string;
  durationMs?: number;
  tokensUsed?: number;
  /** Event type: agent_started, agent_completed, agent_error */
  eventType?: 'agent_started' | 'agent_completed' | 'agent_error';
  /** Human-readable message */
  message?: string;
  /** Event timestamp */
  timestamp?: string;
}

export interface ArtifactEvent {
  executionRoundId: string;
  artifactType: string;
  filePath: string;
  fileName: string;
  language: string;
  sizeBytes: number;
  generatedBy: string;
}

// ============ API Functions ============

/**
 * Start project execution
 */
export async function startExecution(
  projectId: number,
  options: ExecutionStartRequest
): Promise<ExecutionStartResponse> {
  const response = await apiClient.post<ExecutionStartResponse>(
    `/projects/${projectId}/execute/`,
    options
  );
  return response.data;
}

/**
 * Get execution round details
 */
export async function getExecutionRound(roundId: string): Promise<ExecutionRound> {
  const response = await apiClient.get<ExecutionRound>(`/execution/rounds/${roundId}/`);
  return response.data;
}

/**
 * Get execution status with usage stats
 */
export async function getExecutionStatus(roundId: string): Promise<ExecutionStatus> {
  const response = await apiClient.get<ExecutionStatus>(`/execution/rounds/${roundId}/status/`);
  return response.data;
}

/**
 * Cancel a running execution
 */
export async function cancelExecution(roundId: string): Promise<{ status: string; message: string }> {
  const response = await apiClient.post<{ status: string; message: string }>(
    `/execution/rounds/${roundId}/cancel/`
  );
  return response.data;
}

/**
 * List execution rounds
 */
export async function listExecutionRounds(params?: {
  project?: number;
  status?: string;
}): Promise<ExecutionRound[]> {
  const response = await apiClient.get<{ count: number; results: ExecutionRound[] }>('/execution/rounds/', { params });
  return response.data.results;
}

/**
 * Get the latest execution round for a project
 *
 * Returns the most recent execution round (by creation time),
 * or null if no executions exist for this project.
 */
export async function getLatestExecutionRound(projectId: number): Promise<ExecutionRound | null> {
  const response = await apiClient.get<{ count: number; results: ExecutionRound[] }>('/execution/rounds/', {
    params: { project: projectId },
  });
  // Backend returns paginated response ordered by -created_at, so first result is latest
  return response.data.results.length > 0 ? response.data.results[0] : null;
}

/**
 * Get active executions
 */
export async function getActiveExecutions(projectId?: number): Promise<ExecutionRound[]> {
  const params = projectId ? { project: projectId } : undefined;
  const response = await apiClient.get<ExecutionRound[]>('/execution/active/', { params });
  return response.data;
}

/**
 * Get agent selection decisions for an execution round
 */
export async function getAgentDecisions(roundId: string): Promise<AgentSelectionDecision[]> {
  const response = await apiClient.get<AgentSelectionDecision[]>(
    `/execution/rounds/${roundId}/agents/`
  );
  return response.data;
}

/**
 * Get artifacts for an execution round
 */
export async function getExecutionArtifacts(
  roundId: string,
  artifactType?: string
): Promise<ExecutionArtifact[]> {
  const params = artifactType ? { type: artifactType } : undefined;
  const response = await apiClient.get<ExecutionArtifact[]>(
    `/execution/rounds/${roundId}/artifacts/`,
    { params }
  );
  return response.data;
}

/**
 * Get logs for an execution round
 */
export async function getExecutionLogs(
  roundId: string,
  level?: string,
  limit?: number
): Promise<ExecutionLog[]> {
  const params: Record<string, string | number> = {};
  if (level) params.level = level;
  if (limit) params.limit = limit;

  const response = await apiClient.get<ExecutionLog[]>(
    `/execution/rounds/${roundId}/logs/`,
    { params }
  );
  return response.data;
}

// ============ Artifact API ============

/**
 * Get artifact details
 */
export async function getArtifact(artifactId: string): Promise<ExecutionArtifact> {
  const response = await apiClient.get<ExecutionArtifact>(
    `/execution/artifacts/${artifactId}/`
  );
  return response.data;
}

/**
 * Get artifact content
 *
 * Returns the actual content from database or S3.
 * For large files, use getArtifactDownloadUrl instead.
 */
export async function getArtifactContent(artifactId: string): Promise<ArtifactContentResponse> {
  const response = await apiClient.get<ArtifactContentResponse>(
    `/execution/artifacts/${artifactId}/content/`
  );
  return response.data;
}

/**
 * Get artifact download URL
 *
 * Returns presigned S3 URL for large files, or null for DB-stored files.
 */
export async function getArtifactDownloadUrl(
  artifactId: string,
  expiresIn?: number
): Promise<ArtifactDownloadUrlResponse> {
  const params = expiresIn ? { expires_in: expiresIn } : undefined;
  const response = await apiClient.get<ArtifactDownloadUrlResponse>(
    `/execution/artifacts/${artifactId}/download_url/`,
    { params }
  );
  return response.data;
}

/**
 * List all artifacts (with optional filters)
 */
export async function listArtifacts(params?: {
  round?: string;
  type?: string;
}): Promise<ExecutionArtifactListItem[]> {
  const response = await apiClient.get<ExecutionArtifactListItem[]>(
    '/execution/artifacts/',
    { params }
  );
  return response.data;
}

/**
 * Download artifact content as blob
 *
 * Handles both DB-stored and S3-stored artifacts.
 */
export async function downloadArtifact(artifact: ExecutionArtifact | ExecutionArtifactListItem): Promise<Blob> {
  if (artifact.downloadUrl) {
    // S3-stored artifact - fetch from CloudFront/S3
    const response = await fetch(artifact.downloadUrl);
    if (!response.ok) {
      throw new Error(`Failed to download artifact: ${response.statusText}`);
    }
    return response.blob();
  } else {
    // DB-stored artifact - get content via API
    const content = await getArtifactContent(artifact.id);
    return new Blob([content.content], { type: 'text/plain' });
  }
}

// ============ SSE Subscription ============

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

/**
 * Transform backend SSE data (snake_case, nested) to frontend format (camelCase, flat)
 */
function transformConnectedData(data: Record<string, unknown>): ExecutionStatus {
  const progress = data.progress as Record<string, unknown> | null;
  return {
    id: String(data.execution_round_id || data.id || ''),
    status: String(data.status || ''),
    roundNumber: Number(data.round_number || 0),
    startedAt: data.started_at as string | null,
    completedAt: data.completed_at as string | null,
    durationSeconds: data.duration_seconds as number | null,
    summary: String(data.summary || ''),
    errorMessage: String(data.error_message || ''),
    usage: {
      totalTokens: Number(data.total_tokens || 0),
      totalCostUsd: Number(data.total_cost_usd || 0),
      totalLlmCalls: Number(data.total_llm_calls || 0),
    },
    progress: progress ? {
      currentPhase: String(progress.current_phase || ''),
      currentAgent: String(progress.current_agent || ''),
      currentTask: String(progress.current_task || ''),
      progressPercent: Number(progress.progress_percent || 0),
      completedTasks: Number(progress.completed_tasks || 0),
      totalTasks: Number(progress.total_tasks || 0),
      completedRequirements: Number(progress.completed_requirements || 0),
      totalRequirements: Number(progress.total_requirements || 0),
      lastEvent: '',
      lastEventData: {},
      updatedAt: '',
    } : null,
  };
}

/**
 * Transform backend progress event data to frontend format
 */
function transformProgressData(data: Record<string, unknown>): ExecutionProgressEvent {
  return {
    executionRoundId: String(data.execution_round_id || ''),
    status: String(data.status || ''),
    phase: String(data.phase || ''),
    currentAgent: String(data.agent || data.current_agent || ''),
    currentTask: String(data.task || data.current_task || ''),
    progressPercent: Number(data.progress_percent || 0),
    completedTasks: Number(data.completed_tasks || 0),
    totalTasks: Number(data.total_tasks || 0),
    message: String(data.message || ''),
  };
}

/**
 * Subscribe to execution progress via SSE
 *
 * @param roundId - Execution round UUID
 * @param handlers - Event handlers for different event types
 * @returns Cleanup function to close the connection
 *
 * @example
 * ```typescript
 * const cleanup = subscribeToExecution('round-uuid', {
 *   onProgress: (data) => console.log('Progress:', data),
 *   onAgentStart: (data) => console.log('Agent started:', data.agentName),
 *   onCompleted: (data) => console.log('Completed!', data),
 *   onError: (error) => console.error('Error:', error),
 * });
 *
 * // Later, to disconnect:
 * cleanup();
 * ```
 */
export function subscribeToExecution(
  roundId: string,
  handlers: {
    onConnected?: (data: ExecutionStatus) => void;
    onProgress?: (data: ExecutionProgressEvent) => void;
    onAgentStart?: (data: AgentEvent) => void;
    onAgentComplete?: (data: AgentEvent) => void;
    onAgentError?: (data: AgentEvent) => void;
    onArtifactCreated?: (data: ArtifactEvent) => void;
    onStatusChange?: (data: ExecutionStatus) => void;
    onCompleted?: (data: ExecutionStatus) => void;
    onFailed?: (data: ExecutionStatus) => void;
    onCancelled?: (data: ExecutionStatus) => void;
    onError?: (error: Error) => void;
    onHeartbeat?: () => void;
  }
): () => void {
  // EventSource doesn't support custom headers, so pass token via query param
  const token = localStorage.getItem('auth_token');
  let url = `${API_BASE_URL}/execution/rounds/${roundId}/stream/`;
  if (token) {
    url += `?token=${encodeURIComponent(token)}`;
  }

  const eventSource = new EventSource(url);

  eventSource.addEventListener('connected', (event) => {
    try {
      const rawData = JSON.parse(event.data);
      const data = transformConnectedData(rawData);
      console.log('SSE connected (transformed):', data);
      handlers.onConnected?.(data);

      // Also emit initial progress from connected data
      if (rawData.progress) {
        const progressData: ExecutionProgressEvent = {
          executionRoundId: data.id,
          status: data.status,
          phase: data.progress?.currentPhase || '',
          currentAgent: data.progress?.currentAgent || '',
          currentTask: data.progress?.currentTask || '',
          progressPercent: data.progress?.progressPercent || 0,
          completedTasks: data.progress?.completedTasks || 0,
          totalTasks: data.progress?.totalTasks || 0,
          message: '',
        };
        handlers.onProgress?.(progressData);
      }
    } catch (e) {
      console.error('Failed to parse connected event:', e);
    }
  });

  eventSource.addEventListener('execution_progress', (event) => {
    try {
      const rawData = JSON.parse(event.data);
      const data = transformProgressData(rawData);
      console.log('SSE progress (transformed):', data);
      handlers.onProgress?.(data);
    } catch (e) {
      console.error('Failed to parse progress event:', e);
    }
  });

  eventSource.addEventListener('agent_started', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onAgentStart?.(data);
    } catch (e) {
      console.error('Failed to parse agent_started event:', e);
    }
  });

  eventSource.addEventListener('agent_completed', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onAgentComplete?.(data);
    } catch (e) {
      console.error('Failed to parse agent_completed event:', e);
    }
  });

  eventSource.addEventListener('agent_error', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onAgentError?.(data);
    } catch (e) {
      console.error('Failed to parse agent_error event:', e);
    }
  });

  eventSource.addEventListener('artifact_created', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onArtifactCreated?.(data);
    } catch (e) {
      console.error('Failed to parse artifact_created event:', e);
    }
  });

  eventSource.addEventListener('status_change', (event) => {
    try {
      const rawData = JSON.parse(event.data);
      const data = transformConnectedData(rawData);
      handlers.onStatusChange?.(data);
    } catch (e) {
      console.error('Failed to parse status_change event:', e);
    }
  });

  eventSource.addEventListener('execution_completed', (event) => {
    try {
      const rawData = JSON.parse(event.data);
      const data = transformConnectedData(rawData);
      console.log('SSE completed (transformed):', data);
      handlers.onCompleted?.(data);
    } catch (e) {
      console.error('Failed to parse completed event:', e);
    }
  });

  eventSource.addEventListener('execution_failed', (event) => {
    try {
      const rawData = JSON.parse(event.data);
      const data = transformConnectedData(rawData);
      handlers.onFailed?.(data);
    } catch (e) {
      console.error('Failed to parse failed event:', e);
    }
  });

  eventSource.addEventListener('execution_cancelled', (event) => {
    try {
      const rawData = JSON.parse(event.data);
      const data = transformConnectedData(rawData);
      handlers.onCancelled?.(data);
    } catch (e) {
      console.error('Failed to parse cancelled event:', e);
    }
  });

  eventSource.addEventListener('heartbeat', () => {
    handlers.onHeartbeat?.();
  });

  eventSource.addEventListener('error', (event) => {
    const errorMsg = `SSE connection failed for execution ${roundId}. The execution may have completed or does not exist.`;
    handlers.onError?.(new Error(errorMsg));
    console.log('SSE error:', errorMsg, event);
  });

  eventSource.onerror = () => {
    // Silent error handling - execution may be completed or inactive
    handlers.onError?.(new Error(`Execution ${roundId} is not active or has completed`));
  };

  // Return cleanup function
  return () => {
    eventSource.close();
  };
}

/**
 * Subscribe to all active executions for the tenant
 *
 * @param handlers - Event handlers
 * @param projectId - Optional project filter
 * @returns Cleanup function
 */
export function subscribeToActiveExecutions(
  handlers: {
    onConnected?: (data: { activeExecutions: ExecutionRound[] }) => void;
    onExecutionStarted?: (data: ExecutionStartResponse) => void;
    onProgress?: (data: ExecutionProgressEvent) => void;
    onCompleted?: (data: ExecutionStatus) => void;
    onFailed?: (data: ExecutionStatus) => void;
    onError?: (error: Error) => void;
    onHeartbeat?: () => void;
  },
  projectId?: number
): () => void {
  let url = `${API_BASE_URL}/execution/stream/`;
  if (projectId) {
    url += `?project=${projectId}`;
  }

  const eventSource = new EventSource(url);

  eventSource.addEventListener('connected', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onConnected?.(data);
    } catch (e) {
      console.error('Failed to parse connected event:', e);
    }
  });

  eventSource.addEventListener('execution_started', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onExecutionStarted?.(data);
    } catch (e) {
      console.error('Failed to parse execution_started event:', e);
    }
  });

  eventSource.addEventListener('execution_progress', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onProgress?.(data);
    } catch (e) {
      console.error('Failed to parse progress event:', e);
    }
  });

  eventSource.addEventListener('execution_completed', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onCompleted?.(data);
    } catch (e) {
      console.error('Failed to parse completed event:', e);
    }
  });

  eventSource.addEventListener('execution_failed', (event) => {
    try {
      const data = JSON.parse(event.data);
      handlers.onFailed?.(data);
    } catch (e) {
      console.error('Failed to parse failed event:', e);
    }
  });

  eventSource.addEventListener('heartbeat', () => {
    handlers.onHeartbeat?.();
  });

  eventSource.onerror = () => {
    handlers.onError?.(new Error('SSE connection failed'));
  };

  return () => {
    eventSource.close();
  };
}

export default {
  startExecution,
  getExecutionRound,
  getExecutionStatus,
  cancelExecution,
  listExecutionRounds,
  getLatestExecutionRound,
  getActiveExecutions,
  getAgentDecisions,
  getExecutionArtifacts,
  getExecutionLogs,
  subscribeToExecution,
  subscribeToActiveExecutions,
};
