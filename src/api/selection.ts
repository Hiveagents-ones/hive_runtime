/**
 * Agent Selection Decision API - Track AA system's agent selection decisions
 *
 * Corresponds to AgentScope's SelectionDecision and CandidateRanking types.
 */

import apiClient from './client';

// ============ Types ============

export type DecisionSource = 'system' | 'user';

/**
 * Requirement fit breakdown - detailed matching information
 */
export interface RequirementFitBreakdown {
  score: number;
  matched: Record<string, string[]>;
  missing: Record<string, string[]>;
  partialMatches: Record<string, number>;
  rationales: string[];
}

/**
 * Agent selection decision list item (compact)
 */
export interface AgentSelectionListItem {
  id: string;
  agent: number | null;
  agentName: string;
  sBaseScore: number;
  requirementFitScore: number;
  totalScore: number;
  isSelected: boolean;
  isColdStart: boolean;
  decisionSource: DecisionSource;
  selectionOrder: number;
  createdAt: string;
}

/**
 * Agent selection decision full details
 */
export interface AgentSelectionDecision {
  id: string;
  executionRound: string;
  agent: number | null;
  agentName: string;
  sBaseScore: number;
  requirementFitScore: number;
  totalScore: number;
  scoringBreakdown: Record<string, unknown>;
  requirementFitMatched: Record<string, string[]>;
  requirementFitMissing: Record<string, string[]>;
  requirementFitPartial: Record<string, number>;
  requirementFitRationales: string[];
  isColdStart: boolean;
  coldStartSlotReserved: boolean;
  riskNotes: string[];
  isSelected: boolean;
  decisionSource: DecisionSource;
  reasons: string;
  roleAssigned: string;
  selectionOrder: number;
  batchIndex: number;
  createdAt: string;
}

/**
 * Selections grouped by execution round
 */
export interface SelectionsByRound {
  roundId: string;
  roundNumber: number;
  status: string;
  createdAt: string;
  selections: AgentSelectionListItem[];
}

/**
 * Agent selection history with stats
 */
export interface AgentSelectionHistory {
  agentId: number;
  totalSelections: number;
  timesSelected: number;
  selectionRate: number;
  averageScore: number;
  history: AgentSelectionDecision[];
}

// ============ API Functions ============

/**
 * List agent selection decisions with optional filters
 */
export async function listSelections(params?: {
  round?: string;
  agent?: number;
  isSelected?: boolean;
  decisionSource?: DecisionSource;
}): Promise<AgentSelectionListItem[]> {
  const queryParams: Record<string, string> = {};
  if (params?.round) queryParams.round = params.round;
  if (params?.agent) queryParams.agent = String(params.agent);
  if (params?.isSelected !== undefined) queryParams.is_selected = String(params.isSelected);
  if (params?.decisionSource) queryParams.decision_source = params.decisionSource;

  const response = await apiClient.get<AgentSelectionListItem[]>('/execution/selections/', {
    params: queryParams,
  });
  return response.data;
}

/**
 * Get selection decision details
 */
export async function getSelection(selectionId: string): Promise<AgentSelectionDecision> {
  const response = await apiClient.get<AgentSelectionDecision>(
    `/execution/selections/${selectionId}/`
  );
  return response.data;
}

/**
 * Get selections for an execution round
 */
export async function getSelectionsForRound(roundId: string): Promise<AgentSelectionListItem[]> {
  return listSelections({ round: roundId });
}

/**
 * Get the selected agent for an execution round
 */
export async function getSelectedAgent(
  roundId: string
): Promise<AgentSelectionDecision | null> {
  const selections = await listSelections({ round: roundId, isSelected: true });
  if (selections.length === 0) return null;
  return getSelection(selections[0].id);
}

/**
 * Get selections grouped by execution round for a project
 */
export async function getSelectionsByRound(projectId: number): Promise<SelectionsByRound[]> {
  const response = await apiClient.get<SelectionsByRound[]>(
    '/execution/selections/by_round/',
    { params: { project: projectId } }
  );
  return response.data;
}

/**
 * Get selection history for an agent
 */
export async function getAgentSelectionHistory(
  agentId: number
): Promise<AgentSelectionHistory> {
  const response = await apiClient.get<AgentSelectionHistory>(
    '/execution/selections/agent_history/',
    { params: { agent: agentId } }
  );
  return response.data;
}

/**
 * Get all candidates ranked for an execution round (including non-selected)
 */
export async function getRankedCandidates(
  roundId: string
): Promise<AgentSelectionDecision[]> {
  const response = await apiClient.get<AgentSelectionDecision[]>(
    `/execution/selections/`,
    { params: { round: roundId } }
  );
  // Return full details for all candidates
  const details = await Promise.all(
    response.data.map((s: AgentSelectionListItem) => getSelection(s.id))
  );
  return details.sort((a, b) => a.selectionOrder - b.selectionOrder);
}

// ============ Helper Functions ============

/**
 * Format requirement fit as a readable summary
 */
export function formatRequirementFit(decision: AgentSelectionDecision): string {
  const parts: string[] = [];

  // Add matched capabilities
  for (const [field, values] of Object.entries(decision.requirementFitMatched)) {
    if (values.length > 0) {
      parts.push(`${field}: ${values.join(', ')}`);
    }
  }

  return parts.join(' | ') || 'No capabilities matched';
}

/**
 * Get risk level based on risk notes
 */
export function getRiskLevel(decision: AgentSelectionDecision): 'low' | 'medium' | 'high' {
  const notes = decision.riskNotes || [];
  if (notes.length === 0) return 'low';
  if (notes.length <= 2) return 'medium';
  return 'high';
}

/**
 * Get score color class based on score value
 */
export function getScoreColorClass(score: number): string {
  if (score >= 0.8) return 'text-green-600';
  if (score >= 0.6) return 'text-yellow-600';
  if (score >= 0.4) return 'text-orange-600';
  return 'text-red-600';
}

/**
 * Format score as percentage
 */
export function formatScore(score: number): string {
  return `${(score * 100).toFixed(1)}%`;
}

export default {
  listSelections,
  getSelection,
  getSelectionsForRound,
  getSelectedAgent,
  getSelectionsByRound,
  getAgentSelectionHistory,
  getRankedCandidates,
  formatRequirementFit,
  getRiskLevel,
  getScoreColorClass,
  formatScore,
};
