/**
 * Requirement & Delivery Standard API Service
 */

import apiClient from "./client";
import type {
  Requirement,
  RequirementCreate,
  DeliveryStandard,
  RequirementType,
} from "./types";
import {
  keysToCamelCase,
  keysToSnakeCase,
  buildQueryString,
  extractResults,
} from "./utils";

// ============ Requirement CRUD ============

interface RequirementFilters {
  conversation?: number;
  type?: RequirementType;
}

/**
 * Get all requirements with optional filters
 */
export async function getRequirements(
  filters?: RequirementFilters
): Promise<Requirement[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/requirements/${queryString}`);
  const results = extractResults<Requirement>(response.data);
  return keysToCamelCase<Requirement[]>(results);
}

/**
 * Get requirement by ID (includes delivery_standards)
 */
export async function getRequirement(id: number): Promise<Requirement> {
  const response = await apiClient.get(`/requirements/${id}/`);
  return keysToCamelCase<Requirement>(response.data);
}

/**
 * Create a new requirement with optional delivery standards
 */
export async function createRequirement(
  data: RequirementCreate
): Promise<Requirement> {
  const payload = {
    content: data.content,
    type: data.type || "requirement",
    delivery_standards: data.deliveryStandards || [],
    conversation: data.conversationId,
  };
  const response = await apiClient.post("/requirements/", payload);
  return keysToCamelCase<Requirement>(response.data);
}

/**
 * Update a requirement
 */
export async function updateRequirement(
  id: number,
  data: Partial<RequirementCreate>
): Promise<Requirement> {
  const payload: Record<string, unknown> = {};

  if (data.content !== undefined) payload.content = data.content;
  if (data.type !== undefined) payload.type = data.type;
  if (data.deliveryStandards !== undefined) {
    payload.delivery_standards = data.deliveryStandards;
  }

  const response = await apiClient.patch(`/requirements/${id}/`, payload);
  return keysToCamelCase<Requirement>(response.data);
}

/**
 * Delete a requirement
 */
export async function deleteRequirement(id: number): Promise<void> {
  await apiClient.delete(`/requirements/${id}/`);
}

// ============ Delivery Standard CRUD ============

interface DeliveryStandardFilters {
  requirement?: number;
}

/**
 * Get all delivery standards with optional filters
 */
export async function getDeliveryStandards(
  filters?: DeliveryStandardFilters
): Promise<DeliveryStandard[]> {
  const queryString = filters
    ? buildQueryString(filters as Record<string, unknown>)
    : "";
  const response = await apiClient.get(`/delivery-standards/${queryString}`);
  const results = extractResults<DeliveryStandard>(response.data);
  return keysToCamelCase<DeliveryStandard[]>(results);
}

/**
 * Get delivery standard by ID
 */
export async function getDeliveryStandard(
  id: number
): Promise<DeliveryStandard> {
  const response = await apiClient.get(`/delivery-standards/${id}/`);
  return keysToCamelCase<DeliveryStandard>(response.data);
}

/**
 * Create a new delivery standard
 */
export async function createDeliveryStandard(
  requirementId: number,
  content: string,
  order?: number
): Promise<DeliveryStandard> {
  const payload = {
    requirement: requirementId,
    content,
    order: order ?? 0,
  };
  const response = await apiClient.post("/delivery-standards/", payload);
  return keysToCamelCase<DeliveryStandard>(response.data);
}

/**
 * Update a delivery standard
 */
export async function updateDeliveryStandard(
  id: number,
  data: Partial<Omit<DeliveryStandard, "id">>
): Promise<DeliveryStandard> {
  const response = await apiClient.patch(
    `/delivery-standards/${id}/`,
    keysToSnakeCase(data)
  );
  return keysToCamelCase<DeliveryStandard>(response.data);
}

/**
 * Delete a delivery standard
 */
export async function deleteDeliveryStandard(id: number): Promise<void> {
  await apiClient.delete(`/delivery-standards/${id}/`);
}
