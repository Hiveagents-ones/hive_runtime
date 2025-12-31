/**
 * Project Decision API - Technology and architecture decision tracking
 */

import apiClient from './client';

// ============ Types ============

export type DecisionCategory =
  | 'tech_stack'
  | 'architecture'
  | 'file_structure'
  | 'api_design'
  | 'component'
  | 'constraint'
  | 'dependency'
  | 'tooling';

export interface ProjectDecision {
  id: number;
  project: number;
  executionRound: string | null;
  executionRoundId: string | null;
  category: DecisionCategory;
  key: string;
  value: string;
  description: string;
  madeByAgent: number | null;
  madeByAgentName: string;
  roundIndex: number;
  isActive: boolean;
  supersededBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDecisionListItem {
  id: number;
  category: DecisionCategory;
  key: string;
  value: string;
  description: string;
  madeByAgentName: string;
  roundIndex: number;
  isActive: boolean;
  createdAt: string;
}

export interface ProjectDecisionCreate {
  project: number;
  executionRound?: string;
  category: DecisionCategory;
  key: string;
  value: string;
  description?: string;
  madeByAgent?: number;
  roundIndex?: number;
}

export interface ProjectFileRegistry {
  id: number;
  project: number;
  executionRound: string | null;
  filePath: string;
  description: string;
  createdByAgent: number | null;
  createdByAgentName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectContext {
  decisions: ProjectDecisionListItem[];
  fileRegistry: ProjectFileRegistry[];
  contextForPrompt: string;
}

// ============ Decision API Functions ============

/**
 * List all decisions (with optional filters)
 */
export async function listDecisions(params?: {
  project?: number;
  category?: DecisionCategory;
  includeInactive?: boolean;
  executionRound?: string;
}): Promise<ProjectDecisionListItem[]> {
  const queryParams: Record<string, string> = {};
  if (params?.project) queryParams.project = String(params.project);
  if (params?.category) queryParams.category = params.category;
  if (params?.includeInactive) queryParams.include_inactive = 'true';
  if (params?.executionRound) queryParams.execution_round = params.executionRound;

  const response = await apiClient.get<ProjectDecisionListItem[]>('/decisions/', {
    params: queryParams,
  });
  return response.data;
}

/**
 * Get decision details
 */
export async function getDecision(decisionId: number): Promise<ProjectDecision> {
  const response = await apiClient.get<ProjectDecision>(`/decisions/${decisionId}/`);
  return response.data;
}

/**
 * Create a new decision
 */
export async function createDecision(
  data: ProjectDecisionCreate
): Promise<ProjectDecision> {
  const response = await apiClient.post<ProjectDecision>('/decisions/', data);
  return response.data;
}

/**
 * Get decisions for a specific project
 */
export async function getProjectDecisions(
  projectId: number,
  category?: DecisionCategory
): Promise<ProjectDecisionListItem[]> {
  return listDecisions({ project: projectId, category });
}

/**
 * Get decisions grouped by category
 */
export async function getDecisionsByCategory(
  projectId: number
): Promise<Record<DecisionCategory, ProjectDecisionListItem[]>> {
  const decisions = await listDecisions({ project: projectId });

  const grouped: Record<DecisionCategory, ProjectDecisionListItem[]> = {
    tech_stack: [],
    architecture: [],
    file_structure: [],
    api_design: [],
    component: [],
    constraint: [],
    dependency: [],
    tooling: [],
  };

  for (const decision of decisions) {
    if (grouped[decision.category]) {
      grouped[decision.category].push(decision);
    }
  }

  return grouped;
}

// ============ File Registry API Functions ============

/**
 * List file registry entries
 */
export async function listFileRegistry(params?: {
  project?: number;
}): Promise<ProjectFileRegistry[]> {
  const queryParams: Record<string, string> = {};
  if (params?.project) queryParams.project = String(params.project);

  const response = await apiClient.get<ProjectFileRegistry[]>('/file-registry/', {
    params: queryParams,
  });
  return response.data;
}

/**
 * Get file registry for a project
 */
export async function getProjectFileRegistry(
  projectId: number
): Promise<ProjectFileRegistry[]> {
  return listFileRegistry({ project: projectId });
}

// ============ Project Context API Functions ============

/**
 * Get complete project context (decisions + files + prompt context)
 *
 * This endpoint returns all active decisions and file registry entries
 * formatted for use in agent prompts.
 */
export async function getProjectContext(projectId: number): Promise<ProjectContext> {
  const response = await apiClient.get<ProjectContext>(
    `/projects/${projectId}/context/`
  );
  return response.data;
}

// ============ Category Display Helpers ============

export const CATEGORY_LABELS: Record<DecisionCategory, string> = {
  tech_stack: '技术栈',
  architecture: '架构决策',
  file_structure: '文件结构',
  api_design: 'API 设计',
  component: '组件设计',
  constraint: '约束条件',
  dependency: '依赖包',
  tooling: '开发工具',
};

export const CATEGORY_ICONS: Record<DecisionCategory, string> = {
  tech_stack: '🛠️',
  architecture: '🏗️',
  file_structure: '📁',
  api_design: '🔌',
  component: '🧩',
  constraint: '⚠️',
  dependency: '📦',
  tooling: '🔧',
};

/**
 * Get display label for a category
 */
export function getCategoryLabel(category: DecisionCategory): string {
  return CATEGORY_LABELS[category] || category;
}

/**
 * Get icon for a category
 */
export function getCategoryIcon(category: DecisionCategory): string {
  return CATEGORY_ICONS[category] || '📋';
}

export default {
  listDecisions,
  getDecision,
  createDecision,
  getProjectDecisions,
  getDecisionsByCategory,
  listFileRegistry,
  getProjectFileRegistry,
  getProjectContext,
  getCategoryLabel,
  getCategoryIcon,
};
