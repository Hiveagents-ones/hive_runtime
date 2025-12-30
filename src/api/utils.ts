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

  if (typeof obj === "object") {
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

  if (typeof obj === "object") {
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
    if (value !== undefined && value !== null && value !== "") {
      searchParams.append(toSnakeCase(key), String(value));
    }
  }

  const queryString = searchParams.toString();
  return queryString ? `?${queryString}` : "";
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
  if (data && typeof data === "object" && "results" in data) {
    return (data as PaginatedResponse<T>).results;
  }

  // Fallback: return empty array
  return [];
}

/**
 * 通用埋点发送方法
 * @param {Object} options - 埋点配置项
 * @param {string} options.eventId - 标准化事件ID（必填）
 * @param {string} options.page - 页面名称（必填）
 * @param {Object} [options.extra] - 额外上报的自定义字段（可选）
 */
export function trackEvent(options: any) {
  // 1. 校验必填参数，避免上报异常
  if (!options.eventId || !options.page) {
    console.error("埋点参数缺失：eventId和page为必填项");
    return;
  }

  // 2. 构造标准埋点数据（统一字段格式）
  const trackData = {
    eventId: options.eventId, // 事件ID（标准化）
    page: options.page, // 页面名称
    userId: localStorage.getItem("userId") || "匿名用户", // 用户唯一标识
    timestamp: new Date().getTime(), // 事件触发时间戳
    ...options.extra, // 扩展字段（如按钮名称、停留时长）
  };

  // 3. 对接埋点平台SDK（以神策分析为例，可替换为友盟/百度统计等）
  // if (window.sa) {
  //   window.sa.track(trackData.eventId, trackData); // 神策SDK上报
  // } else {
    // 测试环境：打印埋点数据，也可通过fetch发送到自定义后端接口
    console.log("【埋点上报】", trackData);
    // 可选：发送到自己的埋点服务接口
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(trackData),
    });
  // }
}
