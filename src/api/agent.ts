/**
 * Agent API Service
 */

import apiClient from "./client";
import type {
  Agent,
  AgentListItem,
  AgentDetailPanel,
  AgentThinking,
  AgentTaskItem,
  AgentCollaboration,
  // PaginatedResponse,
} from "./types";
import {
  keysToCamelCase,
  keysToSnakeCase,
  buildQueryString,
  extractResults,
} from "./utils";

// ============ Agent CRUD ============

/**
 * Get all agents
 */
export async function getAgents(): Promise<AgentListItem[]> {
  const response = await apiClient.get("/agents/");
  const results = extractResults<AgentListItem>(response.data);
  return keysToCamelCase<AgentListItem[]>(results);
}

/**
 * Get agent by ID
 */
export async function getAgent(id: number): Promise<Agent> {
  const response = await apiClient.get(`/agents/${id}/`);
  return keysToCamelCase<Agent>(response.data);
}

/**
 * Create a new agent
 */
export async function createAgent(data: Partial<Agent>): Promise<Agent> {
  const response = await apiClient.post("/agents/", keysToSnakeCase(data));
  return keysToCamelCase<Agent>(response.data);
}

/**
 * Update an agent
 */
export async function updateAgent(
  id: number,
  data: Partial<Agent>
): Promise<Agent> {
  const response = await apiClient.patch(
    `/agents/${id}/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<Agent>(response.data);
}

/**
 * Delete an agent
 */
export async function deleteAgent(id: number): Promise<void> {
  await apiClient.delete(`/agents/${id}/`);
}

// ============ Agent Detail Panel ============

/**
 * Get agent detail panel data for a specific project
 */
export async function getAgentDetailPanel(
  agentId: number,
  projectId: number
): Promise<AgentDetailPanel> {
  const response = await apiClient.get(
    `/agents/${agentId}/detail-panel/?project=${projectId}`
  );
  return keysToCamelCase<AgentDetailPanel>(response.data);
}

// ============ Agent Thinking ============

interface AgentThinkingFilters {
  agent?: number;
  project?: number;
}

/**
 * Get agent thinkings with optional filters
 */
export async function getAgentThinkings(
  filters?: AgentThinkingFilters
): Promise<AgentThinking[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/agent-thinkings/${queryString}`);
  const results = extractResults<AgentThinking>(response.data);
  return keysToCamelCase<AgentThinking[]>(results);
}

/**
 * Create agent thinking
 */
export async function createAgentThinking(
  data: Omit<AgentThinking, "id" | "createdAt" | "updatedAt">
): Promise<AgentThinking> {
  const response = await apiClient.post(
    "/agent-thinkings/",
    keysToSnakeCase(data)
  );
  return keysToCamelCase<AgentThinking>(response.data);
}

/**
 * Update agent thinking
 */
export async function updateAgentThinking(
  id: number,
  data: Partial<AgentThinking>
): Promise<AgentThinking> {
  const response = await apiClient.patch(
    `/agent-thinkings/${id}/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<AgentThinking>(response.data);
}

// ============ Agent Task Items ============

interface AgentTaskItemFilters {
  agent?: number;
  project?: number;
  category?: string;
  isChecked?: boolean;
}

/**
 * Get agent task items with optional filters
 */
export async function getAgentTaskItems(
  filters?: AgentTaskItemFilters
): Promise<AgentTaskItem[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/agent-task-items/${queryString}`);
  const results = extractResults<AgentTaskItem>(response.data);
  return keysToCamelCase<AgentTaskItem[]>(results);
}

/**
 * Create agent task item
 */
export async function createAgentTaskItem(
  data: Omit<AgentTaskItem, "id" | "createdAt">
): Promise<AgentTaskItem> {
  const response = await apiClient.post(
    "/agent-task-items/",
    keysToSnakeCase(data)
  );
  return keysToCamelCase<AgentTaskItem>(response.data);
}

/**
 * Update agent task item
 */
export async function updateAgentTaskItem(
  id: number,
  data: Partial<AgentTaskItem>
): Promise<AgentTaskItem> {
  const response = await apiClient.patch(
    `/agent-task-items/${id}/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<AgentTaskItem>(response.data);
}

/**
 * Delete agent task item
 */
export async function deleteAgentTaskItem(id: number): Promise<void> {
  await apiClient.delete(`/agent-task-items/${id}/`);
}

// ============ Agent Collaborations ============

interface AgentCollaborationFilters {
  agent?: number;
  project?: number;
  direction?: "received" | "sent";
  fromAgent?: number;
  toAgent?: number;
}

/**
 * Get agent collaborations with optional filters
 */
export async function getAgentCollaborations(
  filters?: AgentCollaborationFilters
): Promise<AgentCollaboration[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/agent-collaborations/${queryString}`);
  const results = extractResults<AgentCollaboration>(response.data);
  return keysToCamelCase<AgentCollaboration[]>(results);
}

/**
 * Create agent collaboration
 */
export async function createAgentCollaboration(
  data: Omit<
    AgentCollaboration,
    "id" | "createdAt" | "fromAgentDetail" | "toAgentDetail"
  >
): Promise<AgentCollaboration> {
  const response = await apiClient.post(
    "/agent-collaborations/",
    keysToSnakeCase(data)
  );
  return keysToCamelCase<AgentCollaboration>(response.data);
}

// ============ Avatar Generation ============

import type {
  AvatarGenerationRequest,
  AvatarGenerationResponse,
  CreateMetasoAgentRequest,
} from "./types";

/**
 * Generate avatars for agents using Nano Banana 2 (Gemini)
 * Note: This API may take longer due to AI image generation, so we use a longer timeout
 */
export async function generateAvatars(
  data: AvatarGenerationRequest
): Promise<AvatarGenerationResponse> {
  const response = await apiClient.post(
    "/agents/generate-avatars/",
    keysToSnakeCase(data),
    { timeout: 180000 } // 3 minutes timeout for image generation
  );
  return keysToCamelCase<AvatarGenerationResponse>(response.data);
}

// ============ Create Metaso Agent ============

/**
 * Create a real Agent from a Metaso-generated specification
 * This is called when user confirms selection of a Metaso agent during team building
 *
 * @param data - Metaso agent spec and project ID
 * @returns The newly created Agent
 */
export async function createMetasoAgent(
  data: CreateMetasoAgentRequest
): Promise<Agent> {
  const response = await apiClient.post(
    "/agents/create-metaso/",
    keysToSnakeCase(data)
  );
  return keysToCamelCase<Agent>(response.data.agent);
}
