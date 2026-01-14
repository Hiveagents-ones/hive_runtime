import type {
  ArtifactEvent,
  AgentEvent,
  ExecutionProgressEvent,
  ExecutionStatus,
} from "@/api/execution";

export interface WorkProps {
  onClosePage: () => void;
  projectId?: number;
  /** SSE 实时推送的工件创建事件 */
  sseArtifacts?: ArtifactEvent[];
  /** 执行轮次 ID，用于实时更新 */
  executionRoundId?: string;
}

export interface DocItemProps {
  id: number;
  name: string;
  introduction: string;
  imgSrc: string;
  checked: boolean;
  url: string;
  size: number;
  type?: string;
  preview?: boolean;
}

/*
---------------------------------
  WorkPreview 预览页面
---------------------------------
*/
export interface WorkPreviewProps {
  onClosePage: () => void;
  projectId?: number;
  agentId?: number | null;
  /** SSE 实时推送的 Agent 事件 */
  sseAgentEvents?: AgentEvent[];
  /** SSE 实时推送的进度事件 */
  sseProgress?: ExecutionProgressEvent | null;
  /** SSE 实时推送的执行状态 */
  sseExecutionData?: ExecutionStatus | null;
  /** 执行轮次 ID */
  executionRoundId?: string;
}

export interface PreviewContainerProps {
  sseProgress?: {
    phase?: string;
    currentAgent?: string;
    currentTask?: string;
    progressPercent?: number;
  } | null;
  sseAgentEvents?: {
    agentName: string;
    eventType?: string;
    message?: string;
    timestamp?: string;
  }[];
  agentName?: string;
}

export interface TabItemProps {
  id: number;
  label: string;
  avatar?: string; // 改为可选属性
  status: string;
  workerName?: string;
  workerPosition?: string;
  workerDescription?: string;
  workerDepartment?: string;
}

export interface WorkerPopupProps {
  visible: boolean;
  position: { x: number; y: number };
  workerInfo?: {
    name: string;
    position: string;
    description: string;
    department: string;
    avatar?: string;
  };
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}
