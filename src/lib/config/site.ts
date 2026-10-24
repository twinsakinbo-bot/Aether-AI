/**
 * Site configuration.
 *
 * Centralizes the public site URL so it can be changed in one place when
 * deploying to a custom domain. The environment variable takes precedence,
 * and the fallback is used only in development.
 */

/**
 * The public base URL of the deployment.
 *
 * Used in documentation, code samples, sitemaps, and OpenGraph metadata.
 * Set NEXT_PUBLIC_SITE_URL in your environment to override the default.
 */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

/**
 * The API base URL for client-side code samples.
 *
 * This is what users copy into their code, so it must always be the public
 * URL, never a relative path.
 */
export const API_BASE_URL = `${SITE_URL}/api/v1`;
