import { describe, expect, it } from 'vitest';

import { responsiveImageProps } from './image.js';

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
