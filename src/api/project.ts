/**
 * Project API Service
 */

import apiClient from "./client";
import type {
  Project,
  ProjectListItem,
  ProjectStats,
  TeamMember,
  TeamMemberCreate,
  Task,
  FileTree,
} from "./types";
import {
  keysToCamelCase,
  keysToSnakeCase,
  buildQueryString,
  extractResults,
} from "./utils";

// ============ Project CRUD ============

interface ProjectFilters {
  status?: "draft" | "in_progress" | "completed" | "cancelled";
}

/**
 * Get all projects
 */
export async function getProjects(
  filters?: ProjectFilters
): Promise<ProjectListItem[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/projects/${queryString}`);
  const results = extractResults<ProjectListItem>(response.data);
  return keysToCamelCase<ProjectListItem[]>(results);
}

/**
 * Get project by ID (includes team_members and tasks)
 */
export async function getProject(id: number): Promise<Project> {
  const response = await apiClient.get(`/projects/${id}/`);
  return keysToCamelCase<Project>(response.data);
}

/**
 * Create a new project
 */
export async function createProject(
  data: Pick<Project, "name" | "description">
): Promise<Project> {
  const response = await apiClient.post("/projects/", keysToSnakeCase(data));
  return keysToCamelCase<Project>(response.data);
}

/**
 * Update a project
 */
export async function updateProject(
  id: number,
  data: Partial<Project>
): Promise<Project> {
  const response = await apiClient.patch(
    `/projects/${id}/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<Project>(response.data);
}

/**
 * Delete a project
 */
export async function deleteProject(id: number): Promise<void> {
  await apiClient.delete(`/projects/${id}/`);
}

// ============ Project Stats ============

/**
 * Get project statistics
 */
export async function getProjectStats(
  projectId: number
): Promise<ProjectStats> {
  const response = await apiClient.get(`/projects/${projectId}/stats/`);
  return keysToCamelCase<ProjectStats>(response.data);
}

// ============ Project Tasks ============

/**
 * Get all tasks for a project
 */
export async function getProjectTasks(projectId: number): Promise<Task[]> {
  const response = await apiClient.get(`/projects/${projectId}/tasks/`);
  return keysToCamelCase<Task[]>(response.data);
}

// ============ Project Team ============

/**
 * Get all team members for a project
 */
export async function getProjectTeam(projectId: number): Promise<TeamMember[]> {
  const response = await apiClient.get(`/projects/${projectId}/team/`);
  return keysToCamelCase<TeamMember[]>(response.data);
}

/**
 * Add a team member to a project
 */
export async function addTeamMember(
  projectId: number,
  data: TeamMemberCreate
): Promise<TeamMember> {
  const payload = {
    project: projectId,
    agent_id: data.agentId,
    role: data.role || "",
  };
  const response = await apiClient.post("/team-members/", payload);
  return keysToCamelCase<TeamMember>(response.data);
}

/**
 * Update a team member
 */
export async function updateTeamMember(
  id: number,
  data: Partial<TeamMemberCreate>
): Promise<TeamMember> {
  const response = await apiClient.patch(
    `/team-members/${id}/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<TeamMember>(response.data);
}

/**
 * Remove a team member
 */
export async function removeTeamMember(id: number): Promise<void> {
  await apiClient.delete(`/team-members/${id}/`);
}

// ============ Project Files ============

/**
 * Get file tree for a project
 */
export async function getProjectFileTree(projectId: number): Promise<FileTree> {
  const response = await apiClient.get(`/projects/${projectId}/file-tree/`);
  return keysToCamelCase<FileTree>(response.data);
}
