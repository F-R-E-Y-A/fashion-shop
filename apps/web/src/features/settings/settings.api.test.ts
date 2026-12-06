import { describe, expect, it } from 'vitest';

import { withPublicShopDefaults } from './settings.api.js';
import { DEFAULT_PUBLIC_SHOP_SETTINGS } from './settings.types.js';

describe('withPublicShopDefaults', () => {
  it('phan hoi khong co khoi homepage van tra du CMS mac dinh', () => {
    const result = withPublicShopDefaults({ shopName: 'Shop A' } as never);
    expect(result.shopName).toBe('Shop A');
    expect(result.homepage).toEqual(DEFAULT_PUBLIC_SHOP_SETTINGS.homepage);
  });

  it('phan hoi rong hoac sai hinh dang roi ve mac dinh', () => {
    expect(withPublicShopDefaults(null)).toEqual(DEFAULT_PUBLIC_SHOP_SETTINGS);
    expect(withPublicShopDefaults({ cartId: 'c1', items: [] } as never).homepage).toEqual(
      DEFAULT_PUBLIC_SHOP_SETTINGS.homepage,
    );
  });

  it('giu gia tri may chu tra ve va bu truong thieu trong tung khoi', () => {
    const result = withPublicShopDefaults({
      homepage: { announcement: { enabled: true, text: 'Sale', linkUrl: '' } },
    });
    expect(result.homepage.announcement.text).toBe('Sale');
    expect(result.homepage.hero).toEqual(DEFAULT_PUBLIC_SHOP_SETTINGS.homepage.hero);
  });
});
