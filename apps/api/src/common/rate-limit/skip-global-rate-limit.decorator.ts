import { SetMetadata } from '@nestjs/common';

export const SKIP_GLOBAL_RATE_LIMIT = 'skipGlobalRateLimit';

/**
 * Bo qua gioi han tan suat chung (ADR-128). Chi dung cho route ma 429 gay hai hon loi ich:
 * webhook/IPN cua ben thu ba (ho khong thu lai dung luc), healthz, SSE (EventSource khong noi lai
 * sau phan hoi khac 200) va lam moi phien (loi bat ky lam web dang xuat khach).
 */
export const SkipGlobalRateLimit = () => SetMetadata(SKIP_GLOBAL_RATE_LIMIT, true);
