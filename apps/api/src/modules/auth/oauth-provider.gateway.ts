import { BadGatewayException, Injectable } from '@nestjs/common';

import type { OAuthProviderSlug } from './dto/oauth.dto.js';

export interface OAuthProfile {
  provider: OAuthProviderSlug;
  providerUserId: string;
  email: string | null;
  emailVerified: boolean;
  fullName: string | null;
  avatarUrl: string | null;
}

export interface OAuthExchangeInput {
  provider: OAuthProviderSlug;
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/**
 * Cong goi API OAuth2 ben ngoai (Google / Zalo). Tach thanh lop truu tuong de kiem thu HTTP
 * thay bang gia lap du lieu trong bo nho ma khong goi mang that.
 */
export abstract class OAuthProviderGateway {
  abstract exchangeCodeForProfile(input: OAuthExchangeInput): Promise<OAuthProfile>;
}

@Injectable()
export class HttpOAuthProviderGateway extends OAuthProviderGateway {
  async exchangeCodeForProfile(input: OAuthExchangeInput): Promise<OAuthProfile> {
    if (input.provider === 'google') {
      return this.exchangeGoogle(input);
    }
    return this.exchangeZalo(input);
  }

  private async exchangeGoogle(input: OAuthExchangeInput): Promise<OAuthProfile> {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: input.code,
        client_id: input.clientId,
        client_secret: input.clientSecret,
        redirect_uri: input.redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      throw new BadGatewayException('Không thể xác thực mã đăng nhập Google.');
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new BadGatewayException('Google không trả về access token hợp lệ.');
    }

    const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!infoRes.ok) {
      throw new BadGatewayException('Không thể lấy thông tin tài khoản từ Google.');
    }
    const info = (await infoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };
    if (!info.sub) {
      throw new BadGatewayException('Hồ sơ Google thiếu định danh người dùng.');
    }
    return {
      provider: 'google',
      providerUserId: info.sub,
      email: info.email?.trim() || null,
      emailVerified: Boolean(info.email_verified),
      fullName: info.name?.trim() || null,
      avatarUrl: info.picture?.trim() || null,
    };
  }

  private async exchangeZalo(input: OAuthExchangeInput): Promise<OAuthProfile> {
    const tokenRes = await fetch('https://oauth.zaloapp.com/v4/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        secret_key: input.clientSecret,
      },
      body: new URLSearchParams({
        code: input.code,
        app_id: input.clientId,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      throw new BadGatewayException('Không thể xác thực mã đăng nhập Zalo.');
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new BadGatewayException('Zalo không trả về access token hợp lệ.');
    }

    const infoRes = await fetch('https://graph.zalo.me/v2.0/me?fields=id,name,picture', {
      headers: { access_token: tokenData.access_token },
    });
    if (!infoRes.ok) {
      throw new BadGatewayException('Không thể lấy thông tin tài khoản từ Zalo.');
    }
    const info = (await infoRes.json()) as {
      id?: string;
      name?: string;
      picture?: { data?: { url?: string } };
      email?: string;
    };
    if (!info.id) {
      throw new BadGatewayException('Hồ sơ Zalo thiếu định danh người dùng.');
    }
    return {
      provider: 'zalo',
      providerUserId: String(info.id),
      email: info.email?.trim() || null,
      emailVerified: Boolean(info.email),
      fullName: info.name?.trim() || null,
      avatarUrl: info.picture?.data?.url?.trim() || null,
    };
  }
}
