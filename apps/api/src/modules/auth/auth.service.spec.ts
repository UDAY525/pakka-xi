import { NotFoundException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('AuthService dev-auth safety guard', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('disables dev auth in production even when ENABLE_DEV_AUTH=true', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ENABLE_DEV_AUTH = 'true';
    const service = new AuthService({} as never, {} as never);
    expect(service.isDevAuthEnabled()).toBe(false);
    await expect(service.devLogin({ email: 'test@pakkaxi.dev' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('disables dev auth when ENABLE_DEV_AUTH is false', () => {
    process.env.NODE_ENV = 'development';
    process.env.ENABLE_DEV_AUTH = 'false';
    const service = new AuthService({} as never, {} as never);
    expect(service.isDevAuthEnabled()).toBe(false);
  });

  it('enables dev auth only in non-production with explicit flag', () => {
    process.env.NODE_ENV = 'development';
    process.env.ENABLE_DEV_AUTH = 'true';
    const service = new AuthService({} as never, {} as never);
    expect(service.isDevAuthEnabled()).toBe(true);
  });
});
