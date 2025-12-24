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
  avatar: string;
  costPerMin: number;
  createdAt: string;
  updatedAt: string;
}

export interface AgentListItem {
  id: number;
  name: string;
  agentNo: string;
  duty: string;
  avatar: string;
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

export interface Project {
  id: number;
  name: string;
  description: string;
  status: 'draft' | 'in_progress' | 'completed' | 'cancelled';
  memberCount: number;
  runTime: string;
  creditsUsage: number;
  totalCost: number;
  progress: number;
  teamMembers: TeamMember[];
  tasks: Task[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectListItem {
  id: number;
  name: string;
  status: 'draft' | 'in_progress' | 'completed' | 'cancelled';
  memberCount: number;
  progress: number;
  totalCost: number;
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
