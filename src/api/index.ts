/**
 * API Service - Unified export
 *
 * Usage:
 *   import { agentApi, projectApi, conversationApi } from '@/api';
 *   import type { Agent, Project, Task } from '@/api';
 *
 *   // Get all agents
 *   const agents = await agentApi.getAgents();
 *
 *   // Get project with details
 *   const project = await projectApi.getProject(1);
 */

// API Client
export { default as apiClient } from './client';

// Types
export type {
  // Agent types
  Agent,
  AgentListItem,
  AgentThinking,
  AgentTaskItem,
  AgentCollaboration,
  AgentDetailPanel,

  // Project types
  Project,
  ProjectListItem,
  ProjectStats,

  // Team types
  TeamMember,
  TeamMemberCreate,

  // Task types
  Task,
  TaskCreate,
  TaskStatus,
  AgentType,

  // Conversation types
  Conversation,
  ConversationListItem,
  ConversationCreate,

  // Message types
  Message,
  MessageCreate,
  MessageType,

  // Requirement types
  Requirement,
  RequirementCreate,
  RequirementType,
  DeliveryStandard,

  // File types
  File,
  FileCreate,
  FileType,
  Folder,
  FolderCreate,
  FolderListItem,
  FileTree,

  // Common types
  PaginatedResponse,
  ApiError,
} from './types';

// Agent API
import * as agentApi from './agent';
export { agentApi };

// Project API
import * as projectApi from './project';
export { projectApi };

// Conversation API
import * as conversationApi from './conversation';
export { conversationApi };

// Requirement API
import * as requirementApi from './requirement';
export { requirementApi };

// Task API
import * as taskApi from './task';
export { taskApi };

// File API
import * as fileApi from './file';
export { fileApi };

// Utils (for advanced usage)
export { keysToCamelCase, keysToSnakeCase, buildQueryString } from './utils';
