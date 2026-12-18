import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { AuthController } from './auth.controller.js';
import type { LoginRequest } from './dto/auth-credentials.request.js';

type NodeEnv = 'development' | 'test' | 'staging' | 'production';

function setup(nodeEnv: NodeEnv) {
  const auth = {
    login: vi.fn(async () => ({
      requiresTwoFactor: false,
      accessToken: 'access',
      refreshToken: 'refresh',
      user: {},
    })),
    logout: vi.fn(async () => undefined),
  };
  const config = {
    get: vi.fn((key: string) =>
      key === 'NODE_ENV' ? nodeEnv : key === 'REFRESH_TOKEN_TTL' ? '30d' : undefined,
    ),
  };
  const controller = new AuthController(auth as never, config as never, {} as never, {} as never);
  const response = { cookie: vi.fn(), clearCookie: vi.fn() };
  return { controller, response, res: response as unknown as Response };
}

describe('AuthController: cookie refresh_token co Secure tren moi moi truong HTTPS (BUG-010)', () => {
  for (const nodeEnv of ['staging', 'production'] as const) {
    it(`BUG-010: ${nodeEnv} dat va xoa refresh_token voi Secure`, async () => {
      const { controller, response, res } = setup(nodeEnv);
      await controller.login({} as LoginRequest, '127.0.0.1', res);
      await controller.logout({ headers: {} } as Request, '127.0.0.1', res);
      expect(response.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'refresh',
        expect.objectContaining({ secure: true, httpOnly: true }),
      );
      expect(response.clearCookie).toHaveBeenCalledWith(
        'refresh_token',
        expect.objectContaining({ secure: true }),
      );
    });
  }

  for (const nodeEnv of ['development', 'test'] as const) {
    it(`${nodeEnv} (HTTP thuong tren may) khong dat Secure`, async () => {
      const { controller, response, res } = setup(nodeEnv);
      await controller.login({} as LoginRequest, '127.0.0.1', res);
      expect(response.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'refresh',
        expect.objectContaining({ secure: false }),
      );
    });
  }
});
