import type { NextFunction, Request, Response } from 'express';

/**
 * Header bao mat cho moi phan hoi cua API (#190 viec 17). Tu viet thay vi them thu vien helmet: API chi tra
 * JSON va trang Swagger, bo header ngan va co dinh, test o security-headers.spec.ts giu tung gia tri.
 * Giao dien web tren Vercel co bo header rieng trong apps/web/vercel.json.
 */

/** JSON khong can nap gi: cam het, cam nhung khung. */
export const API_CSP =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** Swagger UI nap script, CSS, anh tu chinh /api/docs va co mot khoi <style> nhung san. */
export const DOCS_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const HSTS = 'max-age=31536000; includeSubDomains';

export interface SecurityHeaderOptions {
  /** Chi bat khi API chay sau HTTPS (staging, production); tren may HTTP thi trinh duyet bo qua va gay roi. */
  hsts: boolean;
  /** Tien to cua trang Swagger, vd `/api/docs` (gom ca `/api/docs-json`). */
  docsPath?: string;
}

export function securityHeaders(options: SecurityHeaderOptions) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const isDocs = options.docsPath !== undefined && request.path.startsWith(options.docsPath);
    response.setHeader('Content-Security-Policy', isDocs ? DOCS_CSP : API_CSP);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // same-site: web va API cung site (Vercel rewrite /api, hay localhost:5173 voi localhost:3001 khi phat trien).
    response.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    if (options.hsts) response.setHeader('Strict-Transport-Security', HSTS);
    next();
  };
}
