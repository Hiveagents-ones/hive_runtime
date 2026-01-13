/**
 * API Client - Axios instance and interceptors
 */

import axios from 'axios';
import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { emitAuthRequired } from '../contexts/AppContext';
import { clearTokens } from './auth';

// API base URL - can be configured via environment variable
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

// Create axios instance
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000, // 60 seconds default, individual requests can override
  headers: {
    'Content-Type': 'application/json',
  },
});

// URLs that should not include Authorization header
const PUBLIC_URLS = [
  '/auth/oauth/phone/login/',
  '/auth/oauth/phone/send-code/',
  '/auth/oauth/github/',
  '/auth/oauth/wechat/',
  '/auth/oauth/qq/',
];

// Request interceptor
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // Skip auth header for public endpoints (login, send-code, etc.)
    const isPublicUrl = PUBLIC_URLS.some(url => config.url?.includes(url));
    if (isPublicUrl) {
      return config;
    }

    // Add auth token if available
    const token = localStorage.getItem('auth_token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

// Response interceptor
apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    return response;
  },
  (error: AxiosError) => {
    // Handle common errors
    if (error.response) {
      switch (error.response.status) {
        case 401:
          // Unauthorized - 清除过期 token 并触发登录弹窗
          console.error('Unauthorized access - clearing tokens and triggering login modal');
          clearTokens();
          emitAuthRequired();
          break;
        case 403:
          console.error('Forbidden');
          break;
        case 404:
          console.error('Resource not found');
          break;
        case 500:
          console.error('Server error');
          break;
        default:
          console.error('API error:', error.response.status);
      }
    } else if (error.request) {
      console.error('Network error - no response received');
    } else {
      console.error('Request error:', error.message);
    }
    return Promise.reject(error);
  }
);

export default apiClient;
