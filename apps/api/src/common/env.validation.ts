const DEV_FALLBACK_ACCESS_SECRET = 'change-me-access-secret-min-32-chars-dev-only';
const DEV_FALLBACK_REFRESH_SECRET = 'change-me-refresh-secret-min-32-chars-dev-only';
const DEFAULT_WEB_ORIGIN = 'http://localhost:3000';

export function isProductionEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production';
}

export function getJwtAccessSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_ACCESS_SECRET?.trim();
  if (secret) return secret;
  if (isProductionEnv(env)) {
    throw new Error('JWT_ACCESS_SECRET must be set in production');
  }
  return DEV_FALLBACK_ACCESS_SECRET;
}

export function getJwtRefreshSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_REFRESH_SECRET?.trim();
  if (secret) return secret;
  if (isProductionEnv(env)) {
    throw new Error('JWT_REFRESH_SECRET must be set in production');
  }
  return DEV_FALLBACK_REFRESH_SECRET;
}

export function parseAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.WEB_ORIGIN?.trim() || DEFAULT_WEB_ORIGIN;
  const origins = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return origins.length > 0 ? origins : [DEFAULT_WEB_ORIGIN];
}

export function getCorsOriginConfig(env: NodeJS.ProcessEnv = process.env): string | string[] {
  const origins = parseAllowedOrigins(env);
  return origins.length === 1 ? origins[0]! : origins;
}

export function getPrimaryWebOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return parseAllowedOrigins(env)[0]!;
}

function isWeakSecret(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (trimmed.length < 32) return true;
  return /change-me/i.test(trimmed);
}

/**
 * Fails fast in production if critical security configuration is missing,
 * weak, or still set to development defaults.
 */
export function validateRuntimeConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (!isProductionEnv(env)) return;

  const errors: string[] = [];

  if (isWeakSecret(env.JWT_ACCESS_SECRET)) {
    errors.push('JWT_ACCESS_SECRET must be at least 32 characters and not contain "change-me" in production.');
  }
  if (isWeakSecret(env.JWT_REFRESH_SECRET)) {
    errors.push('JWT_REFRESH_SECRET must be at least 32 characters and not contain "change-me" in production.');
  }
  if (env.ENABLE_DEV_AUTH === 'true') {
    errors.push('ENABLE_DEV_AUTH must not be "true" in production.');
  }
  if (!env.DATABASE_URL?.trim()) {
    errors.push('DATABASE_URL must be set in production.');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid production environment configuration:\n- ${errors.join('\n- ')}`);
  }
}
