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

// ============ AA Chat API ============

/**
 * Chat response from AA
 */
export interface ChatResponse {
  userMessage: Message;
  assistantMessage: Message;
  requirementsCreated: Requirement[];
  requirementsUpdated: Requirement[];
}

/**
 * Chat with AA assistant
 *
 * Sends a message to the AA and receives:
 * - The user message (saved)
 * - The assistant's response
 * - Any requirements extracted from the conversation
 *
 * @param conversationId - The conversation to chat in
 * @param content - The user's message content
 * @returns ChatResponse with messages and requirements
 */
export async function chat(
  conversationId: number,
  content: string
): Promise<ChatResponse> {
  const response = await apiClient.post(
    `/conversations/${conversationId}/chat/`,
    { content }
  );
  return keysToCamelCase<ChatResponse>(response.data);
}

/**
 * Extract requirements from conversation
 *
 * Re-analyzes the entire conversation and extracts/updates all requirements.
 * This clears existing requirements and creates new ones.
 *
 * @param conversationId - The conversation to analyze
 * @returns List of extracted requirements
 */
export async function extractRequirements(
  conversationId: number
): Promise<Requirement[]> {
  const response = await apiClient.post(
    `/conversations/${conversationId}/extract_requirements/`
  );
  return keysToCamelCase<Requirement[]>(response.data);
}

// ============ Streaming Chat API ============

/**
 * Stream event types from SSE
 */
export interface ChatStreamTokenEvent {
  type: "token";
  content: string;
}

export interface ChatStreamDoneEvent {
  type: "done";
  userMessage: Message;
  assistantMessage: Message;
  requirementsCreated: Requirement[];
}

export interface ChatStreamErrorEvent {
  type: "error";
  error: string;
}

export type ChatStreamEvent =
  | ChatStreamTokenEvent
  | ChatStreamDoneEvent
  | ChatStreamErrorEvent;

/**
 * Stream chat with AA assistant using Server-Sent Events
 *
 * @param conversationId - The conversation to chat in
 * @param content - The user's message content
 * @param onToken - Callback for each token received
 * @param onDone - Callback when streaming is complete
 * @param onError - Callback on error
 */
export interface ChatStreamRequirementsEvent {
  requirements: Array<{
    content: string;
    type: string;
    deliveryStandards: string[];
  }>;
}

export interface ChatStreamRequirementEvent {
  requirement: {
    content: string;
    type: string;
    deliveryStandards: string[];
  };
  index: number;
}

// New fine-grained streaming events
export interface ChatStreamRequirementStartEvent {
  index: number;
}

export interface ChatStreamRequirementTokenEvent {
  content: string;
  index: number;
}

export interface ChatStreamRequirementEndEvent {
  index: number;
}

export async function chatStream(
  conversationId: number,
  content: string,
  callbacks: {
    onToken?: (token: string) => void;
    onRequirementStart?: (data: ChatStreamRequirementStartEvent) => void;
    onRequirementToken?: (data: ChatStreamRequirementTokenEvent) => void;
    onRequirementEnd?: (data: ChatStreamRequirementEndEvent) => void;
    onRequirement?: (data: ChatStreamRequirementEvent) => void;
    onRequirements?: (data: ChatStreamRequirementsEvent) => void;
    onDone?: (data: ChatStreamDoneEvent) => void;
    onError?: (error: string) => void;
  }
): Promise<void> {
  const API_BASE_URL =
    import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";
  const token = localStorage.getItem("auth_token");

  const response = await fetch(
    `${API_BASE_URL}/conversations/${conversationId}/chat-stream/`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ content }),
    }
  );

  if (!response.ok) {
    const error = await response.text();
    callbacks.onError?.(`HTTP ${response.status}: ${error}`);
    return;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    callbacks.onError?.("No response body");
    return;
  }

  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Parse SSE events from buffer
      const lines = buffer.split("\n");
      buffer = lines.pop() || ""; // Keep incomplete line in buffer

      let eventType = "";
      let eventData = "";

      for (const line of lines) {
        if (line.startsWith("event: ")) {
          eventType = line.slice(7).trim();
        } else if (line.startsWith("data: ")) {
          eventData = line.slice(6);
        } else if (line === "" && eventType && eventData) {
          // End of event, process it
          try {
            const data = JSON.parse(eventData);
            if (eventType === "token") {
              callbacks.onToken?.(data.content);
            } else if (eventType === "requirement_start") {
              // New requirement object started
              callbacks.onRequirementStart?.({
                index: data.index || 0,
              });
            } else if (eventType === "requirement_token") {
              // Streaming token within a requirement
              callbacks.onRequirementToken?.({
                content: data.content || "",
                index: data.index || 0,
              });
            } else if (eventType === "requirement_end") {
              // Requirement object completed
              callbacks.onRequirementEnd?.({
                index: data.index || 0,
              });
            } else if (eventType === "requirement") {
              // Single requirement event (legacy) - incremental update
              const req = data.requirement;
              if (req) {
                callbacks.onRequirement?.({
                  requirement: {
                    content: req.content,
                    type: req.type,
                    deliveryStandards: req.delivery_standards || [],
                  },
                  index: data.index || 0,
                });
              }
            } else if (eventType === "requirements") {
              // Batch requirements event (legacy)
              const requirements = data.requirements?.map((req: {
                content: string;
                type: string;
                delivery_standards?: string[];
              }) => ({
                content: req.content,
                type: req.type,
                deliveryStandards: req.delivery_standards || [],
              })) || [];
              callbacks.onRequirements?.({ requirements });
            } else if (eventType === "done") {
              callbacks.onDone?.({
                type: "done",
                userMessage: keysToCamelCase(data.user_message),
                assistantMessage: keysToCamelCase(data.assistant_message),
                requirementsCreated: keysToCamelCase(data.requirements_created),
              });
            } else if (eventType === "error") {
              callbacks.onError?.(data.error);
            }
          } catch (e) {
            console.error("Failed to parse SSE data:", e, eventData);
          }
          eventType = "";
          eventData = "";
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
