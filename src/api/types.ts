/**
 * API Types - TypeScript interfaces matching backend models
 */

// ============ Agent Types ============

export interface Agent {
  id: number;
  name: string;
  agentNo: string;
  duty: string;
  detail: string;
  preview: string;
  avatar?: string | null;
  costPerMin: number;
  createdAt: string;
  updatedAt: string;
}

export interface AgentListItem {
  id: number;
  name: string;
  agentNo: string;
  duty: string;
  avatar?: string | null;
  costPerMin: number;
  description:string,
}

export interface AgentThinking {
  id: number;
  agent: number;
  project: number;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentTaskItem {
  id: number;
  agent: number;
  project: number;
  category: string;
  content: string;
  isChecked: boolean;
  order: number;
  createdAt: string;
}

export interface AgentCollaboration {
  id: number;
  agent: number;
  project: number;
  direction: 'received' | 'sent';
  fromAgent: number | null;
  fromAgentDetail: AgentListItem | null;
  toAgent: number | null;
  toAgentDetail: AgentListItem | null;
  content: string;
  createdAt: string;
}

export interface AgentDetailPanel {
  agent: Agent;
  thinking: AgentThinking | null;
  taskItems: AgentTaskItem[];
  collaborations: AgentCollaboration[];
}

// ============ Project Types ============

/** Project workflow phases (四个阶段) */
export type ProjectPhase = 'conversation' | 'team_building' | 'working' | 'delivery';

export interface Project {
  id: number;
  name: string;
  description: string;
  status: 'draft' | 'in_progress' | 'completed' | 'cancelled';
  phase: ProjectPhase;
  mainConversation: number | null;
  memberCount: number;
  runTime: string;
  creditsUsage: number;
  totalCost: number;
  progress: number;
  // 执行数据快照
  latestExecutionRoundId: string | null;
  executionSnapshot: ExecutionSnapshot | null;
  teamMembers: TeamMember[];
  tasks: Task[];
  createdAt: string;
  updatedAt: string;
}

/** 执行数据快照（从 Project.execution_snapshot 获取） */
export interface ExecutionSnapshot {
  executionRoundId: string;
  roundNumber: number;
  status: string;
  startedAt: string | null;
  completedAt: string | null;
  durationSeconds: number | null;
  summary: string;
  totalTokens: number;
  totalCostUsd: string;
  totalLlmCalls: number;
  progress: {
    currentPhase: string;
    currentAgent: string;
    currentTask: string;
    progressPercent: number;
    completedTasks: number;
    totalTasks: number;
    completedRequirements: number;
    totalRequirements: number;
  } | null;
  executionRecords: Array<{
    agentName: string;
    status: string;
    startTime: string;
    endTime: string | null;
    durationMs: number | null;
    llmCalls: number;
    totalTokens: number;
    totalCostUsd: string;
    content: string | null;
    errorMessage: string | null;
  }>;
  timelineEvents: Array<{
    id: string;
    timestamp: string;
    eventType: string;
    agentscopeAgentId: string | null;
    nodeId: string | null;
    message: string;
    metadata: Record<string, unknown>;
  }>;
  artifacts: Array<{
    id: string;
    artifactType: string;
    filePath: string;
    fileName: string;
    language: string | null;
    sizeBytes: number;
    createdAt: string;
  }>;
  agentSelections: Array<{
    agent__name: string;
    agent__agentNo: string;
    agent__avatar: string;
    agent__duty: string;
    totalScore: number;
    roleAssigned: string;
  }>;
  capturedAt: string | null;
}

export interface ProjectListItem {
  id: number;
  name: string;
  status: 'draft' | 'in_progress' | 'completed' | 'cancelled';
  phase: ProjectPhase;
  mainConversation: number | null;
  memberCount: number;
  progress: number;
  totalCost: number;
  // 执行数据快照
  latestExecutionRoundId: string | null;
  executionSnapshot: ExecutionSnapshot | null;
  createdAt: string;
}

export interface ProjectStats {
  memberCount: number;
  runTime: string;
  creditsUsage: number;
  totalCost: number;
  progress: number;
  progressTotal: number;
}

// ============ Team Member Types ============

export type MemberStatus = 'Complete' | 'Error' | 'Working' | 'Await';

export interface TeamMember {
  id: number;
  agent: AgentListItem;
  role: string;
  status: MemberStatus;
  timeSpent: string;
  cost: number;
  progress: number;
  progressTotal: number;
  joinedAt: string;
}

export interface TeamMemberCreate {
  agentId: number;
  role?: string;
}

// ============ Task Types ============

export type TaskStatus = 'Complete' | 'Error' | 'Working' | 'Await';
export type AgentType = 'FE' | 'BE' | 'PM' | 'QA' | 'Design';

export interface Task {
  id: number;
  title: string;
  status: TaskStatus;
  agent: AgentListItem | null;
  agentType: AgentType;
  timeSpent: string;
  cost: number;
  progress: number;
  progressTotal: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskCreate {
  title: string;
  status?: TaskStatus;
  agentId?: number;
  agentType?: AgentType;
  timeSpent?: string;
  cost?: number;
  progress?: number;
  progressTotal?: number;
}

// ============ Conversation Types ============

export interface Conversation {
  id: number;
  project: number | null;
  title: string;
  messages: Message[];
  requirements: Requirement[];
  createdAt: string;
  updatedAt: string;
}

export interface ConversationListItem {
  id: number;
  project: number | null;
  title: string;
  messageCount: number;
  createdAt: string;
}

export interface ConversationCreate {
  projectId?: number;
  title?: string;
}

// ============ Message Types ============

export type MessageType = 'user' | 'assistant';

export interface Message {
  id: number;
  type: MessageType;
  content: string;
  createdAt: string;
}

export interface MessageCreate {
  type: MessageType;
  content: string;
}

// ============ Requirement Types ============

export type RequirementType = 'requirement' | 'delivery_standard';

export interface DeliveryStandard {
  id: number;
  content: string;
  order: number;
}

export interface Requirement {
  id: number;
  content: string;
  type: RequirementType;
  deliveryStandards: DeliveryStandard[];
  createdAt: string;
}

export interface RequirementCreate {
  content: string;
  type?: RequirementType;
  deliveryStandards?: string[];
  conversationId?: number;
}

// ============ File/Folder Types ============

export type FileType = 'document' | 'image' | 'video' | 'spreadsheet' | 'presentation' | 'code' | 'other';

export interface File {
  id: number;
  project: number;
  folder: number | null;
  name: string;
  fileType: FileType;
  size: number;
  mimeType: string;
  url: string;
  thumbnailUrl: string;
  description: string;
  path: string;
  createdAt: string;
  updatedAt: string;
}

export interface Folder {
  id: number;
  project: number;
  name: string;
  parent: number | null;
  path: string;
  children: Folder[];
  files: File[];
  createdAt: string;
}

export interface FolderListItem {
  id: number;
  name: string;
  parent: number | null;
  path: string;
  fileCount: number;
  createdAt: string;
}

export interface FileTree {
  totalFiles: number;
  folders: Folder[];
  rootFiles: File[];
}

export interface FileCreate {
  projectId: number;
  folderId?: number;
  name: string;
  fileType?: FileType;
  size?: number;
  mimeType?: string;
  url?: string;
  thumbnailUrl?: string;
  description?: string;
}

export interface FolderCreate {
  projectId: number;
  name: string;
  parentId?: number;
}

// ============ Suggest Agents Types ============

export interface RequirementItem {
  id: string;
  content: string;
  skills?: string[];
}

export interface SuggestAgentsRequest {
  requirements: RequirementItem[];
}

export interface AgentSuggestion {
  role: string;
  agentId: string;
  name: string;
  description: string;
  skills: string[];
  domains: string[];
  tags: string[];
  parentDomain?: string | null;
  systemPrompt?: string | null;
}

export interface SuggestAgentsResponse {
  suggestions: AgentSuggestion[];
  reasoning: string;
  complexity: string;
}

// ============ Avatar Generation Types ============

export interface AvatarGenerationAgent {
  agentId: string;
  name: string;
  description: string;
}

export interface AvatarGenerationRequest {
  agents: AvatarGenerationAgent[];
  style?: 'professional' | 'cartoon' | 'pixel' | '3d';
}

export interface AvatarResult {
  agentId: string;
  avatarUrl: string | null;
  error: string | null;
}

export interface AvatarGenerationResponse {
  results: AvatarResult[];
  successCount: number;
  errorCount: number;
}

// ============ API Response Types ============

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ApiError {
  detail?: string;
  message?: string;
  errors?: Record<string, string[]>;
}

// ============ Metaso Agent Types (Enhanced Team Building) ============

/**
 * 秘塔Agent规格（计划生成，未入库）
 * Metaso Agent Specification - planned but not yet created in Agent pool
 */
export interface MetasoAgentSpec {
  agentId: string; // 临时ID，如 "metaso_frontend_xxx"
  name: string;
  description: string;
  skills: string[];
  domains: string[];
  tags: string[];
  parentDomain?: string | null;
  systemPrompt?: string | null;
  estimatedScore: number;
}

/**
 * 库中Agent信息（用于岗位推荐）
 */
export interface LibraryAgent {
  agentId: number;
  name: string;
  avatar: string;
  duty?: string;
  detail?: string;
  costPerMin?: number;
  score: number;
}

/**
 * 岗位推荐（包含秘塔Agent和库中Agent）
 */
export interface RoleSuggestion {
  role: string;
  metasoAgent: MetasoAgentSpec; // 秘塔Agent规格
  libraryAgent: LibraryAgent | null; // 库中最高分Agent（可能为null）
  defaultIsMetaso: boolean; // 默认选秘塔还是库中Agent
  defaultAgentId: string | number; // 默认Agent的ID
}

/**
 * 增强的推荐响应（包含岗位推荐列表）
 */
export interface SuggestAgentsResponseEnhanced {
  suggestions: RoleSuggestion[];
  reasoning: string;
  complexity: string;
}

/**
 * 排名候选Agent（用于替换选项）
 */
export interface RankedAgent {
  agentId: string | number; // 秘塔临时ID或库中Agent ID
  isMetaso: boolean;
  name: string;
  avatar: string;
  duty: string;
  detail: string;
  costPerMin: number;
  totalScore: number;
  sBaseScore: number;
  requirementFitScore: number;
}

/**
 * 排名请求参数
 */
export interface RankAgentsRequest {
  role: string;
  skills?: string[];
  domains?: string[];
  metasoSpec?: MetasoAgentSpec; // 秘塔Agent规格（用于一起排名）
  offset?: number;
  limit?: number;
}

/**
 * 排名响应
 */
export interface RankAgentsResponse {
  candidates: RankedAgent[];
  hasMore: boolean;
  thresholdReached: boolean;
}

/**
 * 创建秘塔Agent请求
 */
export interface CreateMetasoAgentRequest {
  spec: MetasoAgentSpec;
  projectId: number;
}
