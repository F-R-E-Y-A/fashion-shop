import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

const vercel = JSON.parse(readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')) as {
  headers?: HeaderRule[];
  rewrites?: { source: string; destination: string }[];
};
const indexHtml = readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

function pageRule(): HeaderRule | undefined {
  return vercel.headers?.find((rule) => rule.source.includes('(?!api'));
}

function header(key: string): string | undefined {
  return pageRule()?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;
}

function directive(name: string): string[] {
  const csp = header('Content-Security-Policy') ?? '';
  const found = csp
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .find(([key]) => key === name);
  return found ? found.slice(1) : [];
}

/** Bien source cua Vercel (path-to-regexp) sang RegExp, du cho mau nhom regex trong vercel.json. */
function matches(source: string, pathname: string): boolean {
  return new RegExp(`^${source}$`).test(pathname);
}

describe('Header bao mat cua web tren Vercel (#190 viec 17)', () => {
  it('trang web co CSP, chong nhung khung, nosniff, Referrer-Policy', () => {
    expect(header('Content-Security-Policy')).toBeDefined();
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(directive('frame-ancestors')).toEqual(["'none'"]);
    expect(directive('object-src')).toEqual(["'none'"]);
  });

  it('chi ap cho trang web, khong de len /api (API tu gui header cua no)', () => {
    const source = pageRule()!.source;
    expect(matches(source, '/')).toBe(true);
    expect(matches(source, '/san-pham/ao-thun')).toBe(true);
    expect(matches(source, '/assets/index-abc.js')).toBe(true);
    expect(matches(source, '/apiary')).toBe(true);
    expect(matches(source, '/api')).toBe(false);
    expect(matches(source, '/api/products')).toBe(false);
  });

  it('ADR-241: rewrite SPA khong nuot anh thu nho /_vercel/image, van dua trang ve index.html', () => {
    const spa = vercel.rewrites?.find((rule) => rule.destination === '/index.html');
    expect(spa).toBeDefined();
    expect(matches(spa!.source, '/san-pham/ao-thun')).toBe(true);
    expect(matches(spa!.source, '/_vercel/image')).toBe(false);
    expect(matches(spa!.source, '/assets/index-abc.js')).toBe(false);
    expect(matches(spa!.source, '/api/products')).toBe(false);
  });

  it('script chi tu chinh trang: khong unsafe-inline, khong unsafe-eval', () => {
    expect(directive('script-src')).toEqual(["'self'"]);
    // index.html khong duoc co the <script> noi dong, neu khong CSP tren se chan no.
    const inlineScripts = [...indexHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)];
    expect(inlineScripts).toEqual([]);
  });

  it('cho phep moi nguon ngoai ma index.html nap (phong Google)', () => {
    // preconnect chi mo san ket noi toi kho anh (ADR-241); anh nap tu do thuoc img-src, xet o duoi.
    const tags = [...indexHtml.matchAll(/<(?:link|script)\b[^>]*>/g)].map((m) => m[0]);
    const external = tags
      .filter((tag) => !/rel="preconnect"/.test(tag))
      .flatMap((tag) => [...tag.matchAll(/(?:href|src)="(https:\/\/[^/"]+)/g)].map((m) => m[1]));
    expect(external.length).toBeGreaterThan(0);
    for (const origin of external) {
      const allowed = [...directive('style-src'), ...directive('font-src')].includes(origin);
      expect(allowed, origin).toBe(true);
    }
  });

  it('preconnect chi toi nguon ma CSP cho nap phong, chu hoac anh', () => {
    const preconnects = [...indexHtml.matchAll(/<link\b[^>]*rel="preconnect"[^>]*>/g)].map(
      (m) => /href="(https:\/\/[^/"]+)/.exec(m[0])?.[1],
    );
    expect(preconnects).toContain('https://buggy.yodycdn.com');
    const sources = [...directive('style-src'), ...directive('font-src'), ...directive('img-src')];
    for (const origin of preconnects) {
      expect(sources.includes(origin!) || directive('img-src').includes('https:'), origin).toBe(
        true,
      );
    }
  });

  it('tai anh len Cloudinary tu trinh duyet van goi duoc', () => {
    expect(directive('connect-src')).toContain('https://api.cloudinary.com');
  });
});
