/**
 * API Utils - Helper functions for API operations
 */

/**
 * Convert snake_case to camelCase
 */
export function toCamelCase(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

/**
 * Convert camelCase to snake_case
 */
export function toSnakeCase(str: string): string {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Transform object keys from snake_case to camelCase (recursive)
 */
export function keysToCamelCase<T>(obj: unknown): T {
  if (obj === null || obj === undefined) {
    return obj as T;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => keysToCamelCase(item)) as T;
  }

  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const camelKey = toCamelCase(key);
      result[camelKey] = keysToCamelCase(value);
    }
    return result as T;
  }

  return obj as T;
}

/**
 * Transform object keys from camelCase to snake_case (recursive)
 */
export function keysToSnakeCase<T>(obj: unknown): T {
  if (obj === null || obj === undefined) {
    return obj as T;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => keysToSnakeCase(item)) as T;
  }

  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const snakeKey = toSnakeCase(key);
      result[snakeKey] = keysToSnakeCase(value);
    }
    return result as T;
  }

  return obj as T;
}

/**
 * Build query string from params object
 */
export function buildQueryString(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.append(toSnakeCase(key), String(value));
    }
  }

  const queryString = searchParams.toString();
  return queryString ? `?${queryString}` : '';
}

/**
 * DRF paginated response structure
 */
interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

/**
 * Extract results from DRF paginated response
 * If the response is already an array, return it as-is
 */
export function extractResults<T>(data: unknown): T[] {
  // If it's already an array, return as-is
  if (Array.isArray(data)) {
    return data as T[];
  }

  // If it's a paginated response, extract results
  if (data && typeof data === 'object' && 'results' in data) {
    return (data as PaginatedResponse<T>).results;
  }

  // Fallback: return empty array
  return [];
}

/**
 * 通用埋点发送方法
 * @param {Object} data - 埋点数据
 * @param {string} data.eventId - 标准化事件ID
 * @param {string} data.page - 页面名称
 * @param {string} [data.userId] - 用户ID（可选）
 * @param {Object} [data.extra] - 额外上报字段（可选）
 */
export function trackEvent(data:any) {
  // 1. 补全基础数据
  const trackData = {
    eventId: data.eventId,
    page: data.page,
    userId: data.userId || localStorage.getItem('userId') || '匿名用户',
    timestamp: new Date().getTime(), // 触发时间戳
    ...data.extra // 扩展字段
  };

  // 2. 发送埋点数据（对接埋点平台SDK，这里以神策为例）
  if (window.sa) {
    // 神策SDK的track方法：上报事件
    window.sa.track(trackData.eventId, trackData);
  } else {
    // 测试环境：打印数据，也可通过ajax/post发送到自己的后端
    console.log('埋点数据上报：', trackData);
    // 示例：用fetch发送到自定义埋点接口
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trackData)
    });
  }
}