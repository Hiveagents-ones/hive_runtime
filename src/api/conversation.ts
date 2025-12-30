/**
 * Conversation & Message API Service
 */

import apiClient from "./client";
import type {
  Conversation,
  ConversationListItem,
  ConversationCreate,
  Message,
  MessageCreate,
  Requirement,
  RequirementCreate,
} from "./types";
import {
  keysToCamelCase,
  keysToSnakeCase,
  buildQueryString,
  extractResults,
} from "./utils";

// ============ Conversation CRUD ============

interface ConversationFilters {
  project?: number;
}

/**
 * Get all conversations
 */
export async function getConversations(
  filters?: ConversationFilters
): Promise<ConversationListItem[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/conversations/${queryString}`);
  const results = extractResults<ConversationListItem>(response.data);
  return keysToCamelCase<ConversationListItem[]>(results);
}

/**
 * Get conversation by ID (includes messages and requirements)
 */
export async function getConversation(id: number): Promise<Conversation> {
  const response = await apiClient.get(`/conversations/${id}/`);
  return keysToCamelCase<Conversation>(response.data);
}

/**
 * Create a new conversation
 */
export async function createConversation(
  data: ConversationCreate
): Promise<Conversation> {
  const payload = {
    project: data.projectId,
    title: data.title || "",
  };
  const response = await apiClient.post("/conversations/", payload);
  return keysToCamelCase<Conversation>(response.data);
}

/**
 * Update a conversation
 */
export async function updateConversation(
  id: number,
  data: Partial<ConversationCreate>
): Promise<Conversation> {
  const response = await apiClient.patch(
    `/conversations/${id}/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<Conversation>(response.data);
}

/**
 * Delete a conversation
 */
export async function deleteConversation(id: number): Promise<void> {
  await apiClient.delete(`/conversations/${id}/`);
}

// ============ Conversation Messages ============

/**
 * Add a message to a conversation
 */
export async function addMessage(
  conversationId: number,
  data: MessageCreate
): Promise<Message> {
  const response = await apiClient.post(
    `/conversations/${conversationId}/add_message/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<Message>(response.data);
}

/**
 * Add a requirement to a conversation
 */
export async function addRequirement(
  conversationId: number,
  data: Omit<RequirementCreate, "conversationId">
): Promise<Requirement> {
  const response = await apiClient.post(
    `/conversations/${conversationId}/add_requirement/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<Requirement>(response.data);
}

// ============ Message CRUD ============

interface MessageFilters {
  conversation?: number;
  type?: "user" | "assistant";
}

/**
 * Get all messages with optional filters
 */
export async function getMessages(
  filters?: MessageFilters
): Promise<Message[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/messages/${queryString}`);
  const results = extractResults<Message>(response.data);
  return keysToCamelCase<Message[]>(results);
}

/**
 * Get message by ID
 */
export async function getMessage(id: number): Promise<Message> {
  const response = await apiClient.get(`/messages/${id}/`);
  return keysToCamelCase<Message>(response.data);
}

/**
 * Create a message (standalone, with conversation ID)
 */
export async function createMessage(
  conversationId: number,
  data: MessageCreate
): Promise<Message> {
  const payload = {
    conversation: conversationId,
    ...(keysToSnakeCase(data) as Record<string, unknown>), // 添加类型断言
  };
  const response = await apiClient.post("/messages/", payload);
  return keysToCamelCase<Message>(response.data);
}

/**
 * Update a message
 */
export async function updateMessage(
  id: number,
  data: Partial<MessageCreate>
): Promise<Message> {
  const response = await apiClient.patch(
    `/messages/${id}/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<Message>(response.data);
}

/**
 * Delete a message
 */
export async function deleteMessage(id: number): Promise<void> {
  await apiClient.delete(`/messages/${id}/`);
}
