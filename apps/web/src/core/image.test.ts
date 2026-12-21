import { readFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { responsiveImageProps, retryOriginalImage } from './image.js';

const YODY = 'https://buggy.yodycdn.com/images/product/0cdae8037ec4ac6a12fd5a0b220c5c39.webp';

describe('responsiveImageProps (viec 74)', () => {
  it('sinh srcSet 2 co (400w, 800w) cho anh Cloudinary chua co bien doi', () => {
    const props = responsiveImageProps(
      'https://res.cloudinary.com/demo/image/upload/v1700000/freya/shirt.jpg',
      '(max-width: 640px) 50vw, 25vw',
    );
    expect(props.src).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_limit,w_800,f_auto,q_auto/v1700000/freya/shirt.jpg',
    );
    expect(props.srcSet).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_limit,w_400,f_auto,q_auto/v1700000/freya/shirt.jpg 400w, https://res.cloudinary.com/demo/image/upload/c_limit,w_800,f_auto,q_auto/v1700000/freya/shirt.jpg 800w',
    );
    expect(props.sizes).toBe('(max-width: 640px) 50vw, 25vw');
  });

  it('thay doan bien doi Cloudinary co san thay vi lap chong', () => {
    const props = responsiveImageProps(
      'https://res.cloudinary.com/demo/image/upload/c_limit,w_1600,h_1600,f_auto,q_auto/freya/shirt.jpg',
      '25vw',
    );
    expect(props.srcSet).toContain(
      '/image/upload/c_limit,w_400,f_auto,q_auto/freya/shirt.jpg 400w',
    );
    expect(props.srcSet).toContain(
      '/image/upload/c_limit,w_800,f_auto,q_auto/freya/shirt.jpg 800w',
    );
  });

  it('khong cat nham ten thu muc Cloudinary co dau gach duoi khi khong co v<so>', () => {
    const props = responsiveImageProps(
      'https://res.cloudinary.com/demo/image/upload/fashion_shop/sub_dir/shirt.jpg',
      '25vw',
    );
    expect(props.src).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_limit,w_800,f_auto,q_auto/fashion_shop/sub_dir/shirt.jpg',
    );
    expect(props.srcSet).toBe(
      'https://res.cloudinary.com/demo/image/upload/c_limit,w_400,f_auto,q_auto/fashion_shop/sub_dir/shirt.jpg 400w, https://res.cloudinary.com/demo/image/upload/c_limit,w_800,f_auto,q_auto/fashion_shop/sub_dir/shirt.jpg 800w',
    );
  });

  it('giu nguyen src goc va khong tao srcSet gia cho URL noi bo hoac host khac', () => {
    expect(responsiveImageProps('/images/sample.jpg', '25vw')).toEqual({
      src: '/images/sample.jpg',
    });
    expect(responsiveImageProps('https://example.test/p1.jpg', '25vw')).toEqual({
      src: 'https://example.test/p1.jpg',
    });
  });
});

describe('anh yodycdn va proxy Vercel (ADR-241)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('khong bat proxy thi giu ban goc: yodycdn bo qua ?width= nen srcSet cu chi la hai ban goc', () => {
    expect(responsiveImageProps(YODY, '50vw')).toEqual({ src: YODY });
  });

  it('bat proxy thi thu nho qua /_vercel/image, kem ban goc de lui khi loi', () => {
    vi.stubEnv('VITE_IMAGE_PROXY', 'vercel');
    const props = responsiveImageProps(YODY, '50vw');
    const encoded = encodeURIComponent(YODY);
    expect(props).toEqual({
      src: `/_vercel/image?url=${encoded}&w=800&q=75`,
      srcSet: `/_vercel/image?url=${encoded}&w=400&q=75 400w, /_vercel/image?url=${encoded}&w=800&q=75 800w`,
      sizes: '50vw',
      'data-original': YODY,
    });
  });

  it('proxy chi ap cho host da khai trong vercel.json; Cloudinary van tu bien doi', () => {
    vi.stubEnv('VITE_IMAGE_PROXY', 'vercel');
    expect(responsiveImageProps('https://other.example.test/a.webp', '50vw')).toEqual({
      src: 'https://other.example.test/a.webp',
    });
    // Ngoai mau remotePatterns (https, /images/**) Vercel tra 400: giu ban goc.
    for (const url of [
      'http://buggy.yodycdn.com/images/a.webp',
      'https://buggy.yodycdn.com/x/a.webp',
    ]) {
      expect(responsiveImageProps(url, '50vw')).toEqual({ src: url });
    }
    const cloud = responsiveImageProps(
      'https://res.cloudinary.com/demo/image/upload/v1/freya/a.jpg',
      '50vw',
    );
    expect(cloud.src).toContain('res.cloudinary.com');
    expect(cloud['data-original']).toBeUndefined();
  });

  it('moi do rong component dung va host deu da khai trong images cua vercel.json', () => {
    const vercel = JSON.parse(readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')) as {
      buildCommand: string;
      images: { sizes: number[]; qualities: number[]; remotePatterns: { hostname: string }[] };
    };
    expect(vercel.buildCommand).toContain('VITE_IMAGE_PROXY=vercel');
    // [400, 800] the san pham, [160, 320] bo phoi, [480, 960] o dip/bia bo phoi, [640, 1200] o danh muc.
    for (const width of [160, 320, 400, 480, 640, 800, 960, 1200]) {
      expect(vercel.images.sizes).toContain(width);
    }
    expect(vercel.images.qualities).toContain(75);
    expect(vercel.images.remotePatterns.map((p) => p.hostname)).toContain('buggy.yodycdn.com');
  });

  it('anh proxy loi thi chuyen sang ban goc mot lan, lan sau de component xu ly', () => {
    vi.stubEnv('VITE_IMAGE_PROXY', 'vercel');
    const props = responsiveImageProps(YODY, '50vw');
    const img = document.createElement('img');
    img.setAttribute('src', props.src);
    img.setAttribute('srcset', props.srcSet!);
    img.setAttribute('sizes', props.sizes!);
    img.dataset.original = props['data-original'];

    expect(retryOriginalImage(img)).toBe(true);
    expect(img.getAttribute('src')).toBe(YODY);
    expect(img.hasAttribute('srcset')).toBe(false);
    // Giu sizes: React dung lai the khi doi anh chi dat lai thuoc tinh co gia tri doi.
    expect(img.getAttribute('sizes')).toBe('50vw');
    expect(retryOriginalImage(img)).toBe(false);
  });

  it('anh khong qua proxy loi thi khong co gi de thu', () => {
    const img = document.createElement('img');
    img.setAttribute('src', YODY);
    expect(retryOriginalImage(img)).toBe(false);
  });
});
