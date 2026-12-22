import { Injectable, Logger } from '@nestjs/common';

export interface EmailVerifiedUser {
  id: string;
  email: string;
}

export type EmailVerifiedListener = (user: EmailVerifiedUser) => Promise<void>;

/**
 * Su kien cua auth cho module khac dang ky (ADR-238 quyen loi 5: email chao mung kem ma).
 * Dao chieu phu thuoc: auth khong import notifications hay promotions; module do dang ky listener luc
 * khoi dong. Goi SAU khi transaction xac minh da commit; loi cua listener chi ghi log, khong lam hong
 * xac minh hay dang nhap.
 */
@Injectable()
export class AuthEventsService {
  private readonly logger = new Logger(AuthEventsService.name);
  private readonly emailVerifiedListeners: EmailVerifiedListener[] = [];

  onEmailVerified(listener: EmailVerifiedListener): void {
    this.emailVerifiedListeners.push(listener);
  }

  async emailVerified(user: EmailVerifiedUser): Promise<void> {
    const results = await Promise.allSettled(
      this.emailVerifiedListeners.map((listener) => listener(user)),
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        this.logger.error(
          `[auth-events] email-verified listener failed userId=${user.id}`,
          result.reason instanceof Error ? result.reason.stack : String(result.reason),
        );
      }
    }
  }
}
