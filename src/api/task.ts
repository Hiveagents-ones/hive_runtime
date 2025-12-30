/**
 * Task API Service
 */

import apiClient from "./client";
import type { Task, TaskCreate, TaskStatus, AgentType } from "./types";
import { keysToCamelCase, buildQueryString, extractResults } from "./utils";

// ============ Task CRUD ============

interface TaskFilters {
  project?: number;
  agent?: number;
  status?: TaskStatus;
  agentType?: AgentType;
}

/**
 * Get all tasks with optional filters
 */
export async function getTasks(filters?: TaskFilters): Promise<Task[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/tasks/${queryString}`);
  const results = extractResults<Task>(response.data);
  return keysToCamelCase<Task[]>(results);
}

/**
 * Get task by ID
 */
export async function getTask(id: number): Promise<Task> {
  const response = await apiClient.get(`/tasks/${id}/`);
  return keysToCamelCase<Task>(response.data);
}

/**
 * Create a new task
 */
export async function createTask(
  projectId: number,
  data: TaskCreate
): Promise<Task> {
  const payload = {
    project: projectId,
    title: data.title,
    status: data.status || "Await",
    agent_id: data.agentId,
    agent_type: data.agentType || "",
    time_spent: data.timeSpent || "",
    cost: data.cost || 0,
    progress: data.progress || 0,
    progress_total: data.progressTotal || 100,
  };
  const response = await apiClient.post("/tasks/", payload);
  return keysToCamelCase<Task>(response.data);
}

/**
 * Update a task
 */
export async function updateTask(
  id: number,
  data: Partial<TaskCreate>
): Promise<Task> {
  const payload: Record<string, unknown> = {};

  if (data.title !== undefined) payload.title = data.title;
  if (data.status !== undefined) payload.status = data.status;
  if (data.agentId !== undefined) payload.agent_id = data.agentId;
  if (data.agentType !== undefined) payload.agent_type = data.agentType;
  if (data.timeSpent !== undefined) payload.time_spent = data.timeSpent;
  if (data.cost !== undefined) payload.cost = data.cost;
  if (data.progress !== undefined) payload.progress = data.progress;
  if (data.progressTotal !== undefined)
    payload.progress_total = data.progressTotal;

  const response = await apiClient.patch(`/tasks/${id}/`, payload);
  return keysToCamelCase<Task>(response.data);
}

/**
 * Delete a task
 */
export async function deleteTask(id: number): Promise<void> {
  await apiClient.delete(`/tasks/${id}/`);
}

// ============ Task Status Updates ============

/**
 * Update task status
 */
export async function updateTaskStatus(
  id: number,
  status: TaskStatus
): Promise<Task> {
  return updateTask(id, { status });
}

/**
 * Update task progress
 */
export async function updateTaskProgress(
  id: number,
  progress: number,
  progressTotal?: number
): Promise<Task> {
  const data: Partial<TaskCreate> = { progress };
  if (progressTotal !== undefined) {
    data.progressTotal = progressTotal;
  }
  return updateTask(id, data);
}

/**
 * Mark task as complete
 */
export async function completeTask(id: number): Promise<Task> {
  return updateTask(id, { status: "Complete" });
}

/**
 * Mark task as error
 */
export async function failTask(id: number): Promise<Task> {
  return updateTask(id, { status: "Error" });
}
