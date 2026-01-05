import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Convert legacy HTTP avatar URLs to HTTPS CloudFront URLs
 * Handles the migration from internal server URLs to CloudFront CDN
 */
export function normalizeAvatarUrl(url: string | undefined | null): string | undefined {
  if (!url) return undefined;

  // Replace legacy internal HTTP URLs with CloudFront HTTPS URLs
  const legacyBase = 'http://192.168.110.228:8000/static/avatars/';
  const cloudFrontBase = 'https://d26rgfbarpilag.cloudfront.net/avatars/';

  if (url.startsWith(legacyBase)) {
    return url.replace(legacyBase, cloudFrontBase);
  }

  // Also handle any other http:// URLs by upgrading to https://
  if (url.startsWith('http://')) {
    return url.replace('http://', 'https://');
  }

  return url;
}
