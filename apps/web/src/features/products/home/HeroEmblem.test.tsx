import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  HERO_MOTION_PAUSED_KEY,
  HERO_VIDEO_REST_MS,
  HERO_VIDEO_STALL_MS,
  HERO_VIDEO_START_TIMEOUT_MS,
  HeroEmblem,
} from './HeroEmblem.js';

const LABEL = 'Biểu tượng F.R.E.Y.A.: hai gương mặt nhìn về hai phía, nối bằng một dải vải';
const PAUSE = 'Tạm dừng chuyển động biểu tượng';
const RESUME = 'Phát chuyển động biểu tượng';

/** jsdom khong co matchMedia: gia lap giam chuyen dong va be rong man hinh. */
function mockMedia({ reduced = false, wide = true }: { reduced?: boolean; wide?: boolean } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion')
      ? reduced
      : query.includes('min-width: 768px') && wide,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

function setConnection(value: { saveData?: boolean; effectiveType?: string } | undefined) {
  Object.defineProperty(navigator, 'connection', { configurable: true, value });
}

/** jsdom khong co IntersectionObserver: giu callback de gia lap hero cuon khuat roi hien lai. */
function mockIntersection() {
  const observers: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  return (isIntersecting: boolean) =>
    act(() => observers.forEach((callback) => callback([{ isIntersecting }])));
}

function renderEmblem(decorative = false) {
  return render(<HeroEmblem className="emblem" decorative={decorative} label={LABEL} />);
}

const slot = () => document.querySelector<HTMLElement>('[data-phase]')!;
const video = () => screen.queryByTestId<HTMLVideoElement>('hero-video');
const setHidden = (hidden: boolean) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(hidden ? 'hidden' : 'visible');
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};

describe('Hero: video bieu tuong lap lien tuc, co nut tam dung', () => {
  let play: Mock<() => Promise<void>>;
  let pause: Mock<() => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    play = vi.fn(() => Promise.resolve());
    pause = vi.fn(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
    setConnection(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setConnection(undefined);
  });

  it('khong co matchMedia (trinh duyet cu): chi hien bieu tuong tinh, ten truy cap giu nguyen', () => {
    renderEmblem();
    expect(video()).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('img', { name: LABEL })).toBeInTheDocument();
    expect(slot().dataset.phase).toBe('static');
  });

  it('bat giam chuyen dong: khong co video, khong co nut', () => {
    mockMedia({ reduced: true });
    renderEmblem();
    expect(video()).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it('tiet kiem du lieu hoac mang 2g: khong co video', () => {
    mockMedia();
    setConnection({ saveData: true });
    const { unmount } = renderEmblem();
    expect(video()).toBeNull();
    unmount();
    setConnection({ effectiveType: 'slow-2g' });
    renderEmblem();
    expect(video()).toBeNull();
  });

  it('quan tri dat anh hero: bieu tuong la nen mo an voi trinh doc man hinh, khong chay video', () => {
    mockMedia();
    renderEmblem(true);
    expect(video()).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(slot()).toHaveAttribute('aria-hidden', 'true');
  });

  it('video tat tieng, phat ngay; het vong thi hien bieu tuong that, nghi roi chay lai tu dau', () => {
    mockMedia({ wide: true });
    renderEmblem();
    const element = video()!;
    expect(element.muted).toBe(true);
    expect(element).toHaveAttribute('playsinline');
    expect(element).toHaveAttribute('aria-hidden', 'true');
    expect(element).toHaveAttribute('preload', 'auto');
    expect(element).not.toHaveAttribute('controls');
    expect(element).not.toHaveAttribute('loop');
    const sources = [...element.querySelectorAll('source')].map((source) =>
      source.getAttribute('src'),
    );
    expect(sources).toEqual(['/videos/hero/hero-v1-1080.webm', '/videos/hero/hero-v1-1080.mp4']);
    expect(play).toHaveBeenCalledTimes(1);
    expect(slot().dataset.phase).toBe('loading');
    expect(screen.getByRole('img', { name: LABEL })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: PAUSE })).toBeInTheDocument();

    fireEvent.playing(element);
    expect(slot().dataset.phase).toBe('playing');
    act(() => vi.advanceTimersByTime(HERO_VIDEO_START_TIMEOUT_MS + 100));
    expect(video()).not.toBeNull();

    for (let round = 2; round <= 3; round += 1) {
      element.currentTime = 4.25;
      fireEvent.ended(element);
      expect(slot().dataset.phase).toBe('resting');
      act(() => vi.advanceTimersByTime(HERO_VIDEO_REST_MS - 1));
      expect(play).toHaveBeenCalledTimes(round - 1);
      act(() => vi.advanceTimersByTime(1));
      expect(play).toHaveBeenCalledTimes(round);
      expect(element.currentTime).toBe(0);
      fireEvent.playing(element);
      expect(slot().dataset.phase).toBe('playing');
    }
  });

  it('man hep dung ban 720', () => {
    mockMedia({ wide: false });
    renderEmblem();
    expect(video()!.querySelector('source')).toHaveAttribute(
      'src',
      '/videos/hero/hero-v1-720.webm',
    );
  });

  it('lan dau chua phat duoc sau 1200 ms: bo video va nut, hien bieu tuong tinh', () => {
    mockMedia();
    renderEmblem();
    act(() => vi.advanceTimersByTime(HERO_VIDEO_START_TIMEOUT_MS - 1));
    expect(video()).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(video()).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(slot().dataset.phase).toBe('static');
  });

  it('trinh duyet tu choi phat hoac tep loi: bo video; AbortError do tam dung thi khong', async () => {
    mockMedia();
    play.mockImplementationOnce(() =>
      Promise.reject(new DOMException('blocked', 'NotAllowedError')),
    );
    const first = renderEmblem();
    await act(async () => {
      await Promise.resolve();
    });
    expect(video()).toBeNull();
    first.unmount();

    play.mockImplementationOnce(() => Promise.reject(new DOMException('paused', 'AbortError')));
    const second = renderEmblem();
    await act(async () => {
      await Promise.resolve();
    });
    expect(video()).not.toBeNull();
    second.unmount();

    renderEmblem();
    fireEvent.error(video()!.querySelector('source:last-of-type')!);
    expect(video()).toBeNull();
  });

  it('dung hinh qua 2 giay thi bo; hoi phuc truoc 2 giay thi chay tiep', () => {
    mockMedia();
    renderEmblem();
    const element = video()!;
    fireEvent.playing(element);
    fireEvent.waiting(element);
    act(() => vi.advanceTimersByTime(HERO_VIDEO_STALL_MS - 100));
    fireEvent.playing(element);
    act(() => vi.advanceTimersByTime(HERO_VIDEO_STALL_MS));
    expect(video()).not.toBeNull();
    fireEvent.waiting(element);
    act(() => vi.advanceTimersByTime(HERO_VIDEO_STALL_MS));
    expect(video()).toBeNull();
  });

  it('nut tam dung: dung video, nho qua lan vao sau; bam lai thi chay tu dau', () => {
    mockMedia();
    const first = renderEmblem();
    const element = video()!;
    fireEvent.playing(element);

    fireEvent.click(screen.getByRole('button', { name: PAUSE }));
    expect(pause).toHaveBeenCalled();
    expect(slot().dataset.phase).toBe('resting');
    expect(window.localStorage.getItem(HERO_MOTION_PAUSED_KEY)).toBe('1');
    element.currentTime = 4.25;
    fireEvent.ended(element);
    act(() => vi.advanceTimersByTime(HERO_VIDEO_REST_MS * 2));
    expect(play).toHaveBeenCalledTimes(1);
    first.unmount();

    // Lan vao sau: giu tam dung, khong tai video truoc, nut doi thanh "Phat".
    play.mockClear();
    renderEmblem();
    expect(play).not.toHaveBeenCalled();
    expect(video()).toHaveAttribute('preload', 'none');
    expect(slot().dataset.phase).toBe('resting');
    fireEvent.click(screen.getByRole('button', { name: RESUME }));
    expect(play).toHaveBeenCalledTimes(1);
    expect(video()!.currentTime).toBe(0);
    expect(window.localStorage.getItem(HERO_MOTION_PAUSED_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: PAUSE })).toBeInTheDocument();
  });

  it('chuyen tab: tam ngung, hien bieu tuong; quay lai thi chay tu dau', () => {
    mockMedia();
    renderEmblem();
    fireEvent.playing(video()!);
    setHidden(true);
    expect(pause).toHaveBeenCalled();
    expect(slot().dataset.phase).toBe('resting');
    expect(video()).not.toBeNull();
    setHidden(false);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('cuon qua hero: tam ngung; cuon ve thi chay lai', () => {
    mockMedia();
    const intersect = mockIntersection();
    renderEmblem();
    fireEvent.playing(video()!);
    intersect(true);
    expect(play).toHaveBeenCalledTimes(1);
    intersect(false);
    expect(pause).toHaveBeenCalled();
    expect(slot().dataset.phase).toBe('resting');
    intersect(true);
    expect(play).toHaveBeenCalledTimes(2);
  });
});
