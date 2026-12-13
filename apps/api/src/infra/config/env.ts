import { z } from 'zod';

/**
 * Bien moi truong cua may chu, kiem NGAY LUC KHOI DONG.
 * Thieu hay sai thi dung va in dung ten bien, thay vi chay roi loi o mot cho khong lien quan.
 * ConfigModule.forRoot({ validate: validateEnv }) goi ham nay; them bien moi thi them o day
 * va o .env.example trong cung pull request.
 */
/** Danh sach cong goi API ra ngoai, phay ngan cach. Bo trong: moi cong; `none`: tat het. */
const gatewayList = z
  .union([
    z.literal(''),
    z
      .string()
      .regex(/^(none|(VNPAY|MOMO|MOMO_ATM)(,(VNPAY|MOMO|MOMO_ATM))*)$/u, 'vd VNPAY,MOMO hoac none'),
  ])
  .optional();

/**
 * Bien so co mac dinh: khai ma de trong (`KEY=` trong .env, o trong tren Render) coi nhu chua khai
 * de `.default()` chay. Thieu buoc nay z.coerce.number() ep chuoi rong thanh 0.
 */
const blankAsUnset = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

// looseObject chu khong phai object: z.object() CAT BO moi khoa khong khai bao, nen
// ConfigService.get('<bien chua khai>') se tra ve undefined du .env co bien do.
// Kiem chung: z.object({A}).parse({A,B}) -> {A}. Dung looseObject de bien la van di qua,
// van kiem chat cac bien da khai. Them bien moi thi van phai khai o day de co kiem va co kieu.
export const envSchema = z
  .looseObject({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    /** Cong do nen tang cap (Render, Azure). Khi co thi uu tien hon API_PORT. */
    PORT: z.coerce.number().int().positive().optional(),
    API_PORT: z.coerce.number().int().positive().default(3001),
    DATABASE_URL: z
      .string()
      .min(1, 'thieu chuoi ket noi')
      .refine(
        (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
        'phai bat dau bang postgresql://',
      ),
    /**
     * So ket noi toi da moi API process. Tong cua moi instance (va worker, script) phai nho hon
     * max_connections cua PostgreSQL; checkout giu mot ket noi trong ca transaction tao don.
     */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(200).default(10),
    /** Cho ket noi ranh toi da bao lau (ms) roi bao loi thay vi treo request mai; 0 la cho mai. */
    DATABASE_POOL_TIMEOUT_MS: z.coerce.number().int().min(0).default(10_000),
    /** Cac goc web duoc goi API, cach nhau bang dau phay. Staging dien dung dia chi web cua no. */
    CORS_ORIGINS: z.string().default('http://localhost:5174'),
    /** Bat buoc tu moi truong; khong co default de khong bao gio dua production secret vao ma nguon. */
    JWT_ACCESS_SECRET: z.string().min(32, 'phai dai it nhat 32 ky tu'),
    /** Chuoi thoi luong nguyen duong: 15m, 1h, 30d... */
    JWT_ACCESS_TTL: z
      .string()
      .regex(/^[1-9]\d*[smhd]$/u, 'phai co dang 15m, 1h hoac 30d')
      .default('15m'),
    REFRESH_TOKEN_TTL: z
      .string()
      .regex(/^[1-9]\d*[smhd]$/u, 'phai co dang 15m, 1h hoac 30d')
      .default('30d'),
    /** Dung de tron OTP truoc khi bam HMAC-SHA256; bat buoc, khong co default de khong lo tren prod. */
    OTP_PEPPER: z.string().min(32, 'phai dai it nhat 32 ky tu'),
    /** May chu SMTP gui email xac thuc. Local dung Mailpit (xem docker-compose.yml). */
    SMTP_HOST: z.string().min(1, 'thieu SMTP_HOST'),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .default(false),
    /** Bo trong khi may chu SMTP khong doi xac thuc (Mailpit local). */
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    SMTP_FROM: z.string().min(1, 'thieu SMTP_FROM'),
    /**
     * Redis dung chung cho moi ban sao cua API, giu bo dem gioi han toc do. Bat buoc: gioi han
     * dang nhap/OTP la co che bao mat, khong duoc luu trong bo nho tien trinh (moi ban sao mot so dem
     * rieng thi tang ban sao la vo hieu gioi han). Chi kiem dinh dang; ket noi duoc thu luc chay.
     */
    REDIS_URL: z
      .string()
      .min(1, 'thieu REDIS_URL')
      .refine(
        (value) => value.startsWith('redis://') || value.startsWith('rediss://'),
        'phai bat dau bang redis:// hoac rediss://',
      ),
    /** Tron danh tinh (email, userId) truoc khi dung lam khoa Redis va khoa OTP; khong luu email tho. */
    RATE_LIMIT_PEPPER: z.string().min(32, 'phai dai it nhat 32 ky tu'),
    /**
     * So proxy tin cay dung truoc API (0 = khach noi thang, khong tin X-Forwarded-For). Gioi han
     * theo IP dung req.ip nen phai dung: dat sai thi hoac moi nguoi dung chung mot IP cua proxy (bi
     * gioi han lan nhau), hoac ke tan cong gia mao IP bang X-Forwarded-For. Bat buoc khai bao ro o
     * staging/production, xem superRefine ben duoi.
     */
    TRUST_PROXY_HOPS: z
      .string()
      .regex(/^\d{1,2}$/u, 'phai la so nguyen 0-99')
      .transform(Number)
      .optional(),
    /**
     * Gioi han tan suat chung moi phut (ADR-128): luoi an toan cho moi route, khong thay gioi han
     * rieng cua Auth/checkout/upload. Doc = GET/HEAD/OPTIONS, ghi = phuong thuc con lai. Nguoi da
     * dang nhap dem theo tai khoan, khach dem theo IP. 0 = tat (kiem thu HTTP, e2e chay tu mot IP).
     */
    GLOBAL_RATE_LIMIT_USER_READ: z.coerce.number().int().min(0).default(120),
    GLOBAL_RATE_LIMIT_USER_WRITE: z.coerce.number().int().min(0).default(60),
    GLOBAL_RATE_LIMIT_IP_READ: z.coerce.number().int().min(0).default(300),
    GLOBAL_RATE_LIMIT_IP_WRITE: z.coerce.number().int().min(0).default(60),
    APP_VERSION: z.string().default('0.0.0-dev'),
    VNPAY_TMN_CODE: z.string().optional(),
    VNPAY_HASH_SECRET: z.string().optional(),
    VNPAY_PAYMENT_URL: z.url().default('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html'),
    VNPAY_QUERY_URL: z
      .url()
      .default('https://sandbox.vnpayment.vn/merchant_webapi/api/transaction'),
    VNPAY_RETURN_URL: z.url().default('http://localhost:5174/thanh-toan/ket-qua'),
    MOMO_PARTNER_CODE: z.string().default(''),
    MOMO_ACCESS_KEY: z.string().default(''),
    MOMO_SECRET_KEY: z.string().default(''),
    MOMO_API_URL: z.url().default('https://test-payment.momo.vn/v2/gateway/api'),
    MOMO_RETURN_URL: z.url().default('http://localhost:5174/thanh-toan/ket-qua'),
    MOMO_IPN_URL: z.union([z.literal(''), z.url()]).default(''),
    /**
     * Cong duoc goi API hoan tu dong (ADR-111, de xuat), phay ngan cach, vd `MOMO,MOMO_ATM`. Bo trong:
     * moi cong co refund; `none`: tat het. Cong bi tat thi hoan tay bang ma chuyen khoan nhu COD.
     */
    REFUND_ACCOUNT_KEY: z.string().optional(),
    REFUND_GATEWAYS: gatewayList,
    /**
     * Cong duoc goi API truy van ket qua (VNPAY QueryDR, MoMo query) tu worker doi soat va
     * POST /orders/:id/reconcile (ADR-112, de xuat). Cung dang voi REFUND_GATEWAYS. Cong bi tat chi
     * con chot bang return co chu ky va IPN; dung khi moi truong khong goi ra duoc API cua cong.
     */
    QUERY_GATEWAYS: gatewayList,
    /** Chong bom COD (ADR-038): don tren tran nay hoac khach da giao that bai du so lan thi phai tra truoc. */
    COD_MAX_AMOUNT: z.coerce.number().positive().default(2_000_000),
    COD_MAX_FAILED_DELIVERIES: z.coerce.number().int().positive().default(2),
    // So don COD cung cho shop xac nhan toi da moi tai khoan (ADR-040).
    COD_MAX_PENDING_ORDERS: z.coerce.number().int().positive().default(3),
    // Bao mon trong gio sap het (ADR-195): kha dung con tu 1 toi nguong nay thi bao khach.
    CART_LOW_STOCK_THRESHOLD: z.coerce.number().int().positive().default(3),
    /**
     * Tim kiem ngu nghia (ADR-048): `local` nap mo hinh embedding da ngon ngu ngay trong API (~500 MB
     * RAM, ~7 s nap lan dau, tai mo hinh tu Hugging Face neu chua co trong SEARCH_MODEL_DIR); `off`
     * chi dung luat va tu dien (ADR-019). Mac dinh off de may dev, CI va Render Free 512 MB khong ton RAM.
     */
    SEARCH_SEMANTIC: z.enum(['off', 'local']).default('off'),
    SEARCH_EMBED_MODEL: z.string().min(1).default('Xenova/multilingual-e5-small'),
    /** Thu muc luu mo hinh da tai; trong thi dung thu muc mac dinh cua thu vien. */
    SEARCH_MODEL_DIR: z.string().optional(),
    /** Qua han nay ma chua nhung xong cau truy van thi tra ket qua chi theo luat. */
    SEARCH_SEMANTIC_TIMEOUT_MS: z.coerce.number().int().min(10).max(5000).default(300),
    /**
     * Kho anh danh gia (ADR-055): `cloudinary://<api_key>:<api_secret>@<cloud_name>`, lay o Dashboard
     * Cloudinary. Bo trong thi tat tai anh: API tra 503 UPLOADS_DISABLED, giao dien an nut chon anh.
     */
    CLOUDINARY_URL: z
      .union([
        z.literal(''),
        z
          .string()
          .regex(
            /^cloudinary:\/\/[^:@\s]+:[^@\s]+@[A-Za-z0-9_-]+$/u,
            'phai co dang cloudinary://key:secret@cloud',
          ),
      ])
      .default(''),
    /** Ma commit dang chay: CI truyen GIT_SHA khi dung image; Render tu cap RENDER_GIT_COMMIT. */
    GIT_SHA: z.string().optional(),
    RENDER_GIT_COMMIT: z.string().optional(),
    /** Dia chi goc cua web storefront de gan vao link email giao dich; bo trong lay origin dau cua CORS_ORIGINS. */
    WEB_PUBLIC_URL: z.union([z.literal(''), z.url()]).default(''),
    /** Token bi mat xac thuc webhook hang van chuyen (header x-carrier-token hoac query token). */
    SHIPPING_WEBHOOK_SECRET: z.string().default(''),
    /** Tich hop GHN o che do thu nghiem (ADR-070): bo trong Token/ShopId se tu dong dung che do mo phong du phong. */
    GHN_API_URL: z.url().default('https://dev-online-gateway.ghn.vn/shiip/public-api'),
    GHN_TOKEN: z.string().default(''),
    GHN_SHOP_ID: z
      .union([z.literal(''), z.string().regex(/^\d+$/u, 'phai la ma cua hang GHN so nguyen')])
      .default(''),
    GHN_SERVICE_TYPE_ID: z.coerce.number().int().positive().default(2),
    /** Thoi gian cho toi da (ms) khi bao gia phi ship GHN truoc khi roi ve bieu phi du phong. */
    GHN_QUOTE_TIMEOUT_MS: z.coerce.number().int().min(200).max(10_000).default(2_500),
    /** Thoi gian giu cache bao gia phi ship GHN theo (xa, can nang), don vi ms. 0 = tat cache. */
    GHN_QUOTE_CACHE_TTL_MS: z.coerce.number().int().min(0).max(3_600_000).default(300_000),
    GHN_REQUIRED_NOTE: z
      .enum(['KHONGCHOXEMHANG', 'CHOXEMHANGKHONGTHU', 'CHOTHUHANG'])
      .default('CHOXEMHANGKHONGTHU'),
    GHN_FROM_NAME: z.string().default('F.R.E.Y.A. Store'),
    GHN_FROM_PHONE: z.string().default('0900000000'),
    GHN_FROM_ADDRESS: z.string().default('72 Le Thanh Ton, Phuong Ben Nghe'),
    GHN_FROM_WARD_NAME: z.string().default('Phuong Ben Nghe'),
    GHN_FROM_PROVINCE_NAME: z.string().default('Ho Chi Minh'),
    GHN_FROM_DISTRICT_ID: z.union([z.literal(''), z.coerce.number().int().positive()]).default(''),
    GHN_FROM_WARD_CODE: z.string().default(''),
    // Viec 81: chu ky poll trang thai van don GHN; 0 la tat.
    GHN_POLL_INTERVAL_MS: z.coerce.number().int().min(0).default(600_000),
    /** Worker tong hop snapshot bao cao dinh ky (BUG-088): mac dinh tat o local/test, bat o staging/prod. */
    REPORTING_WORKER_ENABLED: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .default(false),
    REPORTING_WORKER_INTERVAL_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(5 * 60 * 1000),
    /** Dang nhap OAuth Google / Zalo (PH-03 #199, ADR-211). Bo trong thi tat nut dang nhap tuong ung. */
    GOOGLE_CLIENT_ID: z.string().default(''),
    GOOGLE_CLIENT_SECRET: z.string().default(''),
    GOOGLE_REDIRECT_URI: z.union([z.literal(''), z.url()]).default(''),
    ZALO_APP_ID: z.string().default(''),
    ZALO_APP_SECRET: z.string().default(''),
    ZALO_REDIRECT_URI: z.union([z.literal(''), z.url()]).default(''),
    // Viec 146 (ADR-204): shop ghi da thu COD ma GHN chua bao thu qua so gio nay moi coi la lech.
    // De trong thi dung mac dinh thay vi chan khoi dong (render.yaml khai hai bien nay sync: false).
    COD_RECORDED_GRACE_HOURS: z.preprocess(
      blankAsUnset,
      z.coerce.number().int().min(1).default(24),
    ),
    // Viec 146: dong doi soat chua ket thuc duoc hoi lai GHN sau so gio nay.
    COD_RECHECK_HOURS: z.preprocess(blankAsUnset, z.coerce.number().int().min(1).default(6)),
  })
  .superRefine((env, context) => {
    if (env.MOMO_PARTNER_CODE && env.MOMO_ACCESS_KEY && env.MOMO_SECRET_KEY) {
      if (env.NODE_ENV !== 'test' && !env.MOMO_IPN_URL.startsWith('https://'))
        context.addIssue({
          code: 'custom',
          path: ['MOMO_IPN_URL'],
          message: 'phai dung IPN HTTPS khi bat MoMo',
        });
      if (
        ['staging', 'production'].includes(env.NODE_ENV) &&
        !env.MOMO_RETURN_URL.startsWith('https://')
      )
        context.addIssue({
          code: 'custom',
          path: ['MOMO_RETURN_URL'],
          message: 'phai dung HTTPS tren staging/production',
        });
    }
    if (
      (env.NODE_ENV === 'production' || env.NODE_ENV === 'staging') &&
      (env.VNPAY_TMN_CODE || env.VNPAY_HASH_SECRET) &&
      !env.VNPAY_RETURN_URL.startsWith('https://')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['VNPAY_RETURN_URL'],
        message: 'phai dung HTTPS khi bat VNPAY tren staging/production',
      });
    }
    if (
      (env.NODE_ENV === 'production' || env.NODE_ENV === 'staging') &&
      env.TRUST_PROXY_HOPS === undefined
    ) {
      context.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY_HOPS'],
        message:
          'phai khai bao ro o staging/production (0 neu khong co reverse proxy, 1 neu sau mot proxy tin cay)',
      });
    }
    if (Boolean(env.GOOGLE_CLIENT_ID.trim()) !== Boolean(env.GOOGLE_CLIENT_SECRET.trim())) {
      context.addIssue({
        code: 'custom',
        path: [env.GOOGLE_CLIENT_ID.trim() ? 'GOOGLE_CLIENT_SECRET' : 'GOOGLE_CLIENT_ID'],
        message: 'phai khai bao du cap GOOGLE_CLIENT_ID va GOOGLE_CLIENT_SECRET',
      });
    }
    if (Boolean(env.ZALO_APP_ID.trim()) !== Boolean(env.ZALO_APP_SECRET.trim())) {
      context.addIssue({
        code: 'custom',
        path: [env.ZALO_APP_ID.trim() ? 'ZALO_APP_SECRET' : 'ZALO_APP_ID'],
        message: 'phai khai bao du cap ZALO_APP_ID va ZALO_APP_SECRET',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (result.success) return result.data;

  const lines = result.error.issues.map(
    (issue) => `  - ${issue.path.join('.') || '(goc)'}: ${issue.message}`,
  );
  throw new Error(
    `Cau hinh moi truong khong hop le, may chu khong khoi dong:\n${lines.join('\n')}\n` +
      'Chep .env.example thanh .env o goc kho ma roi sua lai.',
  );
}

export const corsOrigins = (value: string): string[] =>
  value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

export const webPublicOrigin = (corsValue: string, explicitWebUrl?: string): string => {
  const clean = explicitWebUrl?.trim();
  if (clean) return clean.replace(/\/+$/u, '');
  return (corsOrigins(corsValue)[0] ?? 'http://localhost:5174').replace(/\/+$/u, '');
};
