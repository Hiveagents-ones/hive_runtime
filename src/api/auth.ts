/**
 * Auth API - OAuth and authentication endpoints
 *
 * Provides functions for OAuth authorization, callback handling,
 * and token management.
 *
 * @example
 * ```tsx
 * import { initiateOAuthLogin, isAuthenticated } from '@/api/auth';
 *
 * // Start OAuth login
 * await initiateOAuthLogin('github');
 *
 * // Check auth status
 * if (isAuthenticated()) {
 *   // User is logged in
 * }
 * ```
 */
import apiClient from "./client";

// ============ Types ============

export interface OAuthAuthorizeResponse {
  auth_url: string;
  state: string;
}

export interface OAuthCallbackResponse {
  tokens: {
    access: string;
    refresh: string;
  };
  user: {
    id: number;
    username: string;
    email?: string;
  };
  is_new_user: boolean;
}

export interface SocialAccount {
  provider: OAuthProvider;
  provider_name: string;
  created_at: string;
}

export type OAuthProvider = "wechat" | "qq" | "github";

// ============ Constants ============

export const OAUTH_PROVIDERS: Record<
  OAuthProvider,
  {
    name: string;
    icon: string;
    color: string;
  }
> = {
  wechat: { name: "微信", icon: "WechatOutlined", color: "#07C160" },
  qq: { name: "QQ", icon: "QqOutlined", color: "#12B7F5" },
  github: { name: "GitHub", icon: "GithubOutlined", color: "#333" },
};

// ============ Storage Keys ============

const TOKEN_KEY = "auth_token";
const REFRESH_TOKEN_KEY = "refresh_token";
const OAUTH_STATE_KEY = "oauth_state";

// ============ API Functions ============

/**
 * Get OAuth authorization URL from backend
 *
 * @param provider - The OAuth provider
 * @returns Authorization URL and state
 */
export async function getOAuthAuthorizeUrl(
  provider: OAuthProvider
): Promise<OAuthAuthorizeResponse> {
  const response = await apiClient.get<OAuthAuthorizeResponse>(
    `/auth/oauth/${provider}/authorize/`
  );
  return response.data;
}

/**
 * Handle OAuth callback - exchange code for tokens
 *
 * @param provider - The OAuth provider
 * @param code - Authorization code from provider
 * @param state - State parameter for CSRF validation
 * @returns Tokens and user info
 */
export async function handleOAuthCallback(
  provider: OAuthProvider,
  code: string,
  state: string
): Promise<OAuthCallbackResponse> {
  const response = await apiClient.get<OAuthCallbackResponse>(
    `/auth/oauth/${provider}/callback/`,
    { params: { code, state } }
  );
  return response.data;
}

/**
 * Get list of social accounts bound to current user
 *
 * @returns List of social accounts
 */
export async function getSocialAccounts(): Promise<SocialAccount[]> {
  const response = await apiClient.get<SocialAccount[]>(
    "/auth/oauth/accounts/"
  );
  return response.data;
}

/**
 * Unbind a social account from current user
 *
 * @param provider - The OAuth provider to unbind
 */
export async function unbindSocialAccount(
  provider: OAuthProvider
): Promise<void> {
  await apiClient.delete(`/auth/oauth/unbind/${provider}/`);
}

// ============ Token Management ============

/**
 * Store authentication tokens in localStorage
 *
 * @param accessToken - JWT access token
 * @param refreshToken - JWT refresh token
 */
export function storeTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

/**
 * Clear authentication tokens from localStorage
 */
export function clearTokens(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

/**
 * Get stored access token
 *
 * @returns Access token or null
 */
export function getAccessToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * Get stored refresh token
 *
 * @returns Refresh token or null
 */
export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

/**
 * Check if user is authenticated
 *
 * @returns True if access token exists
 */
export function isAuthenticated(): boolean {
  return !!getAccessToken();
}

// ============ OAuth State Management ============

/**
 * Store OAuth state for CSRF protection
 *
 * @param state - State parameter from authorization URL
 */
export function storeOAuthState(state: string): void {
  sessionStorage.setItem(OAUTH_STATE_KEY, state);
}

/**
 * Validate and consume OAuth state
 *
 * @param state - State parameter from callback
 * @returns True if state matches stored value
 */
export function validateOAuthState(state: string): boolean {
  const storedState = sessionStorage.getItem(OAUTH_STATE_KEY);
  sessionStorage.removeItem(OAUTH_STATE_KEY);
  return storedState === state;
}

// ============ OAuth Flow ============

/**
 * Initiate OAuth login flow
 *
 * Gets authorization URL from backend and redirects to provider.
 *
 * @param provider - The OAuth provider to use
 */
export async function initiateOAuthLogin(
  provider: OAuthProvider
): Promise<void> {
  const { auth_url, state } = await getOAuthAuthorizeUrl(provider);
  storeOAuthState(state);
  window.location.href = auth_url;
}

/**
 * Complete OAuth login flow
 *
 * Handles callback, stores tokens, and returns user info.
 *
 * @param provider - The OAuth provider
 * @param code - Authorization code
 * @param state - State parameter
 * @returns Callback response with tokens and user
 */
export async function completeOAuthLogin(
  provider: OAuthProvider,
  code: string,
  state: string
): Promise<OAuthCallbackResponse> {
  // Validate state
  if (!validateOAuthState(state)) {
    throw new Error("Invalid OAuth state - possible CSRF attack");
  }

  // Exchange code for tokens
  const response = await handleOAuthCallback(provider, code, state);

  // Store tokens
  storeTokens(response.tokens.access, response.tokens.refresh);

  return response;
}

// ============ Phone Login ============

export interface PhoneLoginResponse {
  tokens: {
    access: string;
    refresh: string;
  };
  user: {
    id: number;
    username: string;
    phone: string;
  };
  is_new_user: boolean;
}

export interface SendCodeResponse {
  message: string;
  hint?: string;
}

/**
 * Send verification code to phone number
 *
 * @param phone - Phone number
 * @returns Success message
 */
export async function sendVerificationCode(
  phone: string
): Promise<SendCodeResponse> {
  const response = await apiClient.post("/auth/oauth/phone/send-code/", {
    phone,
  });
  return response.data;
}

/**
 * Login with phone number and verification code
 *
 * @param phone - Phone number
 * @param code - Verification code
 * @returns Login response with tokens and user info
 */

export async function phoneLogin(
  phone: string,
  verificationCode: string,
  invitationCode: string
): Promise<PhoneLoginResponse> {
  const response = await apiClient.post("/auth/oauth/phone/login/", {
    phone,
    verificationCode,
    invitationCode,
  });
  const data = response.data as PhoneLoginResponse;

  // Store tokens
  storeTokens(data.tokens.access, data.tokens.refresh);

  return data;
}
