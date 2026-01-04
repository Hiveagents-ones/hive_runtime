/**
 * useExecutionStream - React hook for subscribing to execution progress
 *
 * Provides real-time execution progress updates via SSE.
 *
 * @example
 * ```tsx
 * function MonitoringPanel({ executionRoundId }: { executionRoundId: string }) {
 *   const { status, progress, isConnected, error } = useExecutionStream(executionRoundId);
 *
 *   if (!isConnected) return <div>Connecting...</div>;
 *   if (error) return <div>Error: {error.message}</div>;
 *
 *   return (
 *     <div>
 *       <p>Status: {status}</p>
 *       <p>Phase: {progress?.phase}</p>
 *       <p>Progress: {progress?.progressPercent}%</p>
 *       <p>Current Agent: {progress?.currentAgent}</p>
 *     </div>
 *   );
 * }
 * ```
 */

import { useState, useEffect, useRef } from 'react';
import { subscribeToExecution } from '@/api/execution';
import type {
  ExecutionStatus,
  ExecutionProgressEvent,
  AgentEvent,
  ArtifactEvent,
} from '@/api/execution';

export interface ExecutionStreamState {
  /** Current execution status */
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | null;
  /** Current progress details */
  progress: ExecutionProgressEvent | null;
  /** Full execution status data */
  executionData: ExecutionStatus | null;
  /** Whether SSE connection is active */
  isConnected: boolean;
  /** Connection error if any */
  error: Error | null;
  /** List of recent agent events */
  agentEvents: AgentEvent[];
  /** List of created artifacts */
  artifacts: ArtifactEvent[];
}

export interface UseExecutionStreamOptions {
  /** Callback when execution completes */
  onCompleted?: (data: ExecutionStatus) => void;
  /** Callback when execution fails */
  onFailed?: (data: ExecutionStatus) => void;
  /** Callback when execution is cancelled */
  onCancelled?: (data: ExecutionStatus) => void;
  /** Callback on any progress update */
  onProgress?: (data: ExecutionProgressEvent) => void;
  /** Callback when agent starts */
  onAgentStart?: (data: AgentEvent) => void;
  /** Callback when agent completes */
  onAgentComplete?: (data: AgentEvent) => void;
  /** Callback when artifact is created */
  onArtifactCreated?: (data: ArtifactEvent) => void;
  /** Maximum number of agent events to keep in history */
  maxAgentEvents?: number;
  /** Maximum number of artifacts to track */
  maxArtifacts?: number;
}

/**
 * Hook for subscribing to execution progress via SSE
 *
 * @param executionRoundId - The execution round UUID to subscribe to
 * @param options - Configuration options
 * @returns Current execution state and progress
 */
export function useExecutionStream(
  executionRoundId: string | null,
  options: UseExecutionStreamOptions = {}
): ExecutionStreamState {
  const {
    onCompleted,
    onFailed,
    onCancelled,
    onProgress,
    onAgentStart,
    onAgentComplete,
    onArtifactCreated,
    maxAgentEvents = 50,
    maxArtifacts = 100,
  } = options;

  const [state, setState] = useState<ExecutionStreamState>({
    status: null,
    progress: null,
    executionData: null,
    isConnected: false,
    error: null,
    agentEvents: [],
    artifacts: [],
  });

  // Use refs for callbacks to avoid reconnecting when they change
  const callbacksRef = useRef({
    onCompleted,
    onFailed,
    onCancelled,
    onProgress,
    onAgentStart,
    onAgentComplete,
    onArtifactCreated,
  });

  // Update callback refs
  useEffect(() => {
    callbacksRef.current = {
      onCompleted,
      onFailed,
      onCancelled,
      onProgress,
      onAgentStart,
      onAgentComplete,
      onArtifactCreated,
    };
  }, [onCompleted, onFailed, onCancelled, onProgress, onAgentStart, onAgentComplete, onArtifactCreated]);

  useEffect(() => {
    if (!executionRoundId) {
      setState((prev) => ({ ...prev, isConnected: false }));
      return;
    }

    // Reset state when execution round changes
    setState({
      status: null,
      progress: null,
      executionData: null,
      isConnected: false,
      error: null,
      agentEvents: [],
      artifacts: [],
    });

    const cleanup = subscribeToExecution(executionRoundId, {
      onConnected: (data) => {
        setState((prev) => ({
          ...prev,
          isConnected: true,
          status: data.status as ExecutionStreamState['status'],
          executionData: data,
          error: null,
        }));
      },

      onProgress: (data) => {
        setState((prev) => ({
          ...prev,
          progress: data,
          status: data.status as ExecutionStreamState['status'],
        }));
        callbacksRef.current.onProgress?.(data);
      },

      onAgentStart: (data) => {
        const enrichedData = {
          ...data,
          eventType: 'agent_started' as const,
          message: data.task || `${data.agentName} 开始执行任务`,
          timestamp: new Date().toISOString(),
        };
        setState((prev) => ({
          ...prev,
          agentEvents: [...prev.agentEvents.slice(-(maxAgentEvents - 1)), enrichedData],
        }));
        callbacksRef.current.onAgentStart?.(enrichedData);
      },

      onAgentComplete: (data) => {
        const enrichedData = {
          ...data,
          eventType: 'agent_completed' as const,
          message: data.output || `${data.agentName} 完成任务`,
          timestamp: new Date().toISOString(),
        };
        setState((prev) => ({
          ...prev,
          agentEvents: [...prev.agentEvents.slice(-(maxAgentEvents - 1)), enrichedData],
        }));
        callbacksRef.current.onAgentComplete?.(enrichedData);
      },

      onAgentError: (data) => {
        const enrichedData = {
          ...data,
          eventType: 'agent_error' as const,
          message: data.error || `${data.agentName} 执行出错`,
          timestamp: new Date().toISOString(),
        };
        setState((prev) => ({
          ...prev,
          agentEvents: [...prev.agentEvents.slice(-(maxAgentEvents - 1)), enrichedData],
        }));
      },

      onArtifactCreated: (data) => {
        setState((prev) => ({
          ...prev,
          artifacts: [...prev.artifacts.slice(-(maxArtifacts - 1)), data],
        }));
        callbacksRef.current.onArtifactCreated?.(data);
      },

      onStatusChange: (data) => {
        setState((prev) => ({
          ...prev,
          status: data.status as ExecutionStreamState['status'],
          executionData: data,
        }));
      },

      onCompleted: (data) => {
        setState((prev) => ({
          ...prev,
          status: 'completed',
          executionData: data,
          isConnected: false,
        }));
        callbacksRef.current.onCompleted?.(data);
      },

      onFailed: (data) => {
        setState((prev) => ({
          ...prev,
          status: 'failed',
          executionData: data,
          isConnected: false,
        }));
        callbacksRef.current.onFailed?.(data);
      },

      onCancelled: (data) => {
        setState((prev) => ({
          ...prev,
          status: 'cancelled',
          executionData: data,
          isConnected: false,
        }));
        callbacksRef.current.onCancelled?.(data);
      },

      onError: (error) => {
        setState((prev) => ({
          ...prev,
          error,
          isConnected: false,
        }));
      },

      onHeartbeat: () => {
        // Connection is alive, no state update needed
      },
    });

    // Cleanup on unmount or when execution round changes
    return cleanup;
  }, [executionRoundId, maxAgentEvents, maxArtifacts]);

  return state;
}

export default useExecutionStream;
