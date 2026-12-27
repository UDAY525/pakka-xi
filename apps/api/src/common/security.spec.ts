import {
  getCorsOriginConfig,
  getJwtAccessSecret,
  getPrimaryWebOrigin,
  parseAllowedOrigins,
  validateRuntimeConfig,
} from './env.validation';

describe('validateRuntimeConfig & env helpers', () => {
  const strongAccess = 'a'.repeat(40);
  const strongRefresh = 'b'.repeat(40);

  it('allows dev defaults when NODE_ENV is not production', () => {
    expect(() =>
      validateRuntimeConfig({
        NODE_ENV: 'development',
        ENABLE_DEV_AUTH: 'true',
      }),
    ).not.toThrow();
    expect(getJwtAccessSecret({ NODE_ENV: 'development' })).toContain('dev-only');
  });

  it('rejects missing or default JWT secrets in production', () => {
    expect(() =>
      validateRuntimeConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://prod/db',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);

    expect(() =>
      validateRuntimeConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://prod/db',
        JWT_ACCESS_SECRET: 'change-me-access-secret-min-32-chars-dev-only',
        JWT_REFRESH_SECRET: strongRefresh,
      }),
    ).toThrow(/change-me/i);

    expect(() =>
      validateRuntimeConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://prod/db',
        JWT_ACCESS_SECRET: 'too-short',
        JWT_REFRESH_SECRET: strongRefresh,
      }),
    ).toThrow(/at least 32 characters/);
  });

  it('rejects ENABLE_DEV_AUTH=true in production', () => {
    expect(() =>
      validateRuntimeConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://prod/db',
        JWT_ACCESS_SECRET: strongAccess,
        JWT_REFRESH_SECRET: strongRefresh,
        ENABLE_DEV_AUTH: 'true',
      }),
    ).toThrow(/ENABLE_DEV_AUTH/);
  });

  it('passes in production with strong secrets and disabled dev auth', () => {
    expect(() =>
      validateRuntimeConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://prod/db',
        JWT_ACCESS_SECRET: strongAccess,
        JWT_REFRESH_SECRET: strongRefresh,
        ENABLE_DEV_AUTH: 'false',
      }),
    ).not.toThrow();
    expect(getJwtAccessSecret({ NODE_ENV: 'production', JWT_ACCESS_SECRET: strongAccess })).toBe(strongAccess);
  });

  it('throws when getJwtAccessSecret is called without a secret in production', () => {
    expect(() => getJwtAccessSecret({ NODE_ENV: 'production' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('parses single and comma-separated WEB_ORIGIN values cleanly', () => {
    expect(parseAllowedOrigins({ WEB_ORIGIN: 'https://pakkaxi.app/' })).toEqual(['https://pakkaxi.app']);
    expect(getCorsOriginConfig({ WEB_ORIGIN: 'https://pakkaxi.app' })).toBe('https://pakkaxi.app');

    const multi = { WEB_ORIGIN: 'https://pakkaxi.app/, https://www.pakkaxi.app ' };
    expect(parseAllowedOrigins(multi)).toEqual(['https://pakkaxi.app', 'https://www.pakkaxi.app']);
    expect(getCorsOriginConfig(multi)).toEqual(['https://pakkaxi.app', 'https://www.pakkaxi.app']);
    expect(getPrimaryWebOrigin(multi)).toBe('https://pakkaxi.app');
  });
});
