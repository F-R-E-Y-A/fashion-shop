import { expect, test } from '@playwright/test';

/**
 * Hero trang chu (products LOG, ADR-221): video "dai vai ket thanh chu R" lap lien tuc, nghi o bieu
 * tuong that giua hai vong; nut nho tam dung va nho qua lan tai lai; nguoi bat giam chuyen dong chi
 * thay bieu tuong tinh. Chua co use case rieng cho hero nen ten bai khong mang ma UC.
 */
const EMBLEM = /^Biểu tượng F\.R\.E\.Y\.A\./u;
const PAUSE = 'Tạm dừng chuyển động biểu tượng';
const RESUME = 'Phát chuyển động biểu tượng';

test('Trang chủ: video biểu tượng lặp liên tục, nút tạm dừng được nhớ; bật giảm chuyển động thì không có video', async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto('/');
    const slot = page.locator('[data-phase]').first();
    await expect(page.getByRole('img', { name: EMBLEM })).toBeVisible();
    await expect(page.getByTestId('hero-video')).toHaveCount(1);

    // Mot vong 4,25 s, nghi 3 s: thay du playing -> resting -> playing la da lap.
    await expect(slot).toHaveAttribute('data-phase', 'playing', { timeout: 5_000 });
    await expect(slot).toHaveAttribute('data-phase', 'resting', { timeout: 8_000 });
    await expect(slot).toHaveAttribute('data-phase', 'playing', { timeout: 6_000 });

    await page.getByRole('button', { name: PAUSE }).click();
    await expect(slot).toHaveAttribute('data-phase', 'resting');
    expect(await page.getByTestId('hero-video').evaluate((v: HTMLVideoElement) => v.paused)).toBe(
      true,
    );

    await page.reload();
    await expect(page.getByRole('button', { name: RESUME })).toBeVisible();
    await expect(slot).toHaveAttribute('data-phase', 'resting');
    await page.getByRole('button', { name: RESUME }).click();
    await expect(slot).toHaveAttribute('data-phase', 'playing', { timeout: 5_000 });
  } finally {
    await context.close();
  }

  const reduced = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const page = await reduced.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('search')).toBeVisible();
    await expect(page.getByRole('img', { name: EMBLEM })).toBeVisible();
    await expect(page.getByTestId('hero-video')).toHaveCount(0);
    await expect(page.getByRole('button', { name: PAUSE })).toHaveCount(0);
  } finally {
    await reduced.close();
  }
});
