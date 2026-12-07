import { describe, expect, it } from 'vitest';

import { envSchema } from '../../infra/config/env.js';

const baseRequired = {
  NODE_ENV: 'staging',
  TRUST_PROXY_HOPS: '1',
  DATABASE_URL: 'postgresql://local:local@localhost:5432/fashion_shop',
  JWT_ACCESS_SECRET: 'test-access-secret-with-at-least-thirty-two-characters',
  OTP_PEPPER: 'test-otp-pepper-with-at-least-thirty-two-characters',
  SMTP_HOST: 'localhost',
  SMTP_FROM: 'no-reply@example.com',
  REDIS_URL: 'redis://localhost:6379',
  RATE_LIMIT_PEPPER: 'test-rate-limit-pepper-with-at-least-thirty-two-chars',
};

describe('PH-02 Issue #195 GHN & webhook env vars declared in render.yaml', () => {
  it('cho phep de trong tat ca bien GHN/webhook sync: false ma khong chan API khoi dong tren staging', () => {
    const parsed = envSchema.parse({
      ...baseRequired,
      GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
      GHN_TOKEN: '',
      GHN_SHOP_ID: '',
      SHIPPING_WEBHOOK_SECRET: '',
      GHN_FROM_DISTRICT_ID: '',
      GHN_FROM_WARD_CODE: '',
    });

    expect(parsed.GHN_API_URL).toBe('https://dev-online-gateway.ghn.vn/shiip/public-api');
    expect(parsed.GHN_TOKEN).toBe('');
    expect(parsed.GHN_SHOP_ID).toBe('');
    expect(parsed.SHIPPING_WEBHOOK_SECRET).toBe('');
    expect(parsed.GHN_FROM_DISTRICT_ID).toBe('');
    expect(parsed.GHN_FROM_WARD_CODE).toBe('');
  });

  it('chap nhan gia tri GHN sandbox hop le va tu choi GHN_SHOP_ID khong phai so nguyen', () => {
    const valid = envSchema.parse({
      ...baseRequired,
      GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
      GHN_TOKEN: 'sandbox-token-example',
      GHN_SHOP_ID: '240354',
      SHIPPING_WEBHOOK_SECRET: 'webhook-secret-example',
      GHN_FROM_DISTRICT_ID: '1442',
      GHN_FROM_WARD_CODE: '20109',
    });

    expect(valid.GHN_SHOP_ID).toBe('240354');
    expect(valid.GHN_FROM_DISTRICT_ID).toBe(1442);
    expect(valid.GHN_FROM_WARD_CODE).toBe('20109');

    const invalidShop = envSchema.safeParse({ ...baseRequired, GHN_SHOP_ID: 'shop-abc' });
    expect(invalidShop.success).toBe(false);
  });
});
