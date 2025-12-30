/**
 * File & Folder API Service
 */

import apiClient from "./client";
import type {
  File,
  FileCreate,
  FileType,
  Folder,
  FolderCreate,
  FolderListItem,
  FileTree,
} from "./types";
import {
  keysToCamelCase,
  keysToSnakeCase,
  buildQueryString,
  extractResults,
} from "./utils";

// ============ Folder CRUD ============

interface FolderFilters {
  project?: number;
  parent?: number | null;
}

/**
 * Get all folders with optional filters
 */
export async function getFolders(
  filters?: FolderFilters
): Promise<FolderListItem[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/folders/${queryString}`);
  const results = extractResults<FolderListItem>(response.data);
  return keysToCamelCase<FolderListItem[]>(results);
}

/**
 * Get folder by ID (includes children and files)
 */
export async function getFolder(id: number): Promise<Folder> {
  const response = await apiClient.get(`/folders/${id}/`);
  return keysToCamelCase<Folder>(response.data);
}

/**
 * Create a new folder
 */
export async function createFolder(data: FolderCreate): Promise<Folder> {
  const payload = {
    project: data.projectId,
    name: data.name,
    parent: data.parentId || null,
  };
  const response = await apiClient.post("/folders/", payload);
  return keysToCamelCase<Folder>(response.data);
}

/**
 * Update a folder
 */
export async function updateFolder(
  id: number,
  data: Partial<FolderCreate>
): Promise<Folder> {
  const payload: Record<string, unknown> = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.parentId !== undefined) payload.parent = data.parentId;

  const response = await apiClient.patch(`/folders/${id}/`, payload);
  return keysToCamelCase<Folder>(response.data);
}

/**
 * Delete a folder
 */
export async function deleteFolder(id: number): Promise<void> {
  await apiClient.delete(`/folders/${id}/`);
}

// ============ File CRUD ============

interface FileFilters {
  project?: number;
  folder?: number | null;
  fileType?: FileType;
  page?: number;
}

/**
 * Get all files with optional filters
 */
export async function getFiles(filters?: FileFilters): Promise<File[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/files/${queryString}`);
  const results = extractResults<File>(response.data);
  return keysToCamelCase<File[]>(results);
}

export async function getPreviewFiles(filters?: FileFilters): Promise<File[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/files/previewable/${queryString}`);
  const results = extractResults<File>(response.data);
  return keysToCamelCase<File[]>(results);
}
/**
 * Get file by ID
 */
export async function getFile(id: number): Promise<File> {
  const response = await apiClient.get(`/files/${id}/`);
  return keysToCamelCase<File>(response.data);
}

/**
 * Create a new file record
 */
export async function createFile(data: FileCreate): Promise<File> {
  const payload = {
    project: data.projectId,
    folder: data.folderId || null,
    name: data.name,
    file_type: data.fileType || "other",
    size: data.size || 0,
    mime_type: data.mimeType || "",
    url: data.url || "",
    thumbnail_url: data.thumbnailUrl || "",
    description: data.description || "",
  };
  const response = await apiClient.post("/files/", payload);
  return keysToCamelCase<File>(response.data);
}

/**
 * Update a file
 */
export async function updateFile(
  id: number,
  data: Partial<FileCreate>
): Promise<File> {
  const payload: Record<string, unknown> = {};

  if (data.folderId !== undefined) payload.folder = data.folderId;
  if (data.name !== undefined) payload.name = data.name;
  if (data.fileType !== undefined) payload.file_type = data.fileType;
  if (data.size !== undefined) payload.size = data.size;
  if (data.mimeType !== undefined) payload.mime_type = data.mimeType;
  if (data.url !== undefined) payload.url = data.url;
  if (data.thumbnailUrl !== undefined)
    payload.thumbnail_url = data.thumbnailUrl;
  if (data.description !== undefined) payload.description = data.description;

  const response = await apiClient.patch(`/files/${id}/`, payload);
  return keysToCamelCase<File>(response.data);
}

/**
 * Delete a file
 */
export async function deleteFile(id: number): Promise<void> {
  await apiClient.delete(`/files/${id}/`);
}

// ============ File Search ============

/**
 * Search files by name
 */
export async function searchFiles(
  query: string,
  projectId?: number
): Promise<File[]> {
  const params: Record<string, unknown> = { q: query };
  if (projectId) params.project = projectId;

  const queryString = buildQueryString(params);
  const response = await apiClient.get(`/files/search/${queryString}`);
  const results = extractResults<File>(response.data);
  return keysToCamelCase<File[]>(results);
}

export async function searchPreviewFiles(
  query: string,
  projectId?: number
): Promise<File[]> {
  const params: Record<string, unknown> = { q: query };
  if (projectId) params.project = projectId;

  const queryString = buildQueryString(params);
  const response = await apiClient.get(
    `/files/search-previewable/${queryString}`
  );
  const results = extractResults<File>(response.data);
  return keysToCamelCase<File[]>(results);
}

// ============ File Tree ============

/**
 * Get complete file tree for a project
 * (Re-exported from project.ts for convenience)
 */
export async function getFileTree(projectId: number): Promise<FileTree> {
  const response = await apiClient.get(`/projects/${projectId}/file-tree/`);
  return keysToCamelCase<FileTree>(response.data);
}
