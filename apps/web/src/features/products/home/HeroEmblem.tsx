import { useEffect, useRef, useState } from 'react';

import styles from './HeroEmblem.module.css';

/** Khoa localStorage: nguoi xem da bam tam dung chuyen dong bieu tuong; giu qua cac lan vao trang. */
export const HERO_MOTION_PAUSED_KEY = 'freya:hero-motion-paused';
/** Lan phat dau chua chay duoc sau ngan nay ms (mang cham, tu choi tu phat) thi bo video. */
export const HERO_VIDEO_START_TIMEOUT_MS = 1200;
/** Dung hinh giua chung qua ngan nay ms thi bo video. */
export const HERO_VIDEO_STALL_MS = 2000;
/** Hoa tan giua khung cuoi va bieu tuong that; khop `transition` o HeroEmblem.module.css. */
export const HERO_VIDEO_FADE_MS = 600;
/** Bieu tuong that dung yen ngan nay ms (tinh ca luc hoa tan) roi vong sau moi bat dau. */
export const HERO_VIDEO_REST_MS = 3000;

/** Tep da cat, can va nen o apps/web/public/videos/hero (lenh ffmpeg: products LOG, ADR-221). */
const VIDEO_BASE = '/videos/hero/hero-v1';

/**
 * static: khong co video (khong duoc phep, hoac loi); loading: dang cho lan phat dau, van hien bieu
 * tuong; playing: video phu bieu tuong; resting: bieu tuong that giua hai vong, khi tam dung hay khi
 * hero khuat.
 */
type Phase = 'static' | 'loading' | 'playing' | 'resting';

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Chi chay video khi trinh duyet cho chuyen dong, khong tiet kiem du lieu va mang khong qua cham.
 * Khong co matchMedia (jsdom, trinh duyet rat cu) thi khong chay. Khong xuat ham nay: tep chi xuat
 * component va hang so thi Fast Refresh moi nap nong duoc (xuat ham thuong lam Vite nap lai ca cay).
 */
function canPlayHeroVideo(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (connection?.saveData === true) return false;
  return connection?.effectiveType !== '2g' && connection?.effectiveType !== 'slow-2g';
}

function readPaused(): boolean {
  try {
    return window.localStorage.getItem(HERO_MOTION_PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

function writePaused(paused: boolean): void {
  try {
    if (paused) window.localStorage.setItem(HERO_MOTION_PAUSED_KEY, '1');
    else window.localStorage.removeItem(HERO_MOTION_PAUSED_KEY);
  } catch {
    // Trinh duyet chan localStorage: chi tam dung trong lan xem nay.
  }
}

function videoSize(): 1080 | 720 {
  return window.matchMedia('(min-width: 768px)').matches ? 1080 : 720;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * O bieu tuong cua hero. Video "dai vai ket thanh chu R" lap lien tuc phu dung bieu tuong: chay xong
 * thi hoa tan sang bieu tuong that (khung cuoi trung bieu tuong), dung yen HERO_VIDEO_REST_MS roi vong
 * sau hoa tan nguoc vao dai vai. Nut nho o goc cho tam dung (WCAG 2.2.2: chuyen dong tu chay qua 5 s
 * phai dung duoc). Hero khuat khoi man hinh hoac tab an thi tam ngung, hien lai thi chay tu dau.
 * Giam chuyen dong, tiet kiem du lieu, mang 2g, video loi hay cham: chi hien bieu tuong tinh.
 * `decorative`: quan tri dat anh hero rieng, bieu tuong lui lam nen mo, khong chay video.
 */
export function HeroEmblem({
  className,
  decorative,
  label,
}: {
  className: string;
  decorative: boolean;
  label: string;
}) {
  const [paused, setPaused] = useState(readPaused);
  const [phase, setPhase] = useState<Phase>(() =>
    !decorative && canPlayHeroVideo() ? (paused ? 'resting' : 'loading') : 'static',
  );
  const [size] = useState(() => (phase === 'static' ? 720 : videoSize()));
  const slotRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pausedRef = useRef(paused);
  const controlRef = useRef<{ pause: () => void; resume: () => void } | null>(null);
  const active = !decorative && phase !== 'static';

  useEffect(() => {
    const video = videoRef.current;
    const slot = slotRef.current;
    if (!active || !video || !slot) return;
    let failed = false;
    let started = false;
    let userPaused = pausedRef.current;
    let hidden = document.visibilityState === 'hidden';
    let offscreen = false;
    let startTimer: number | undefined;
    let stallTimer: number | undefined;
    let restTimer: number | undefined;

    const clearTimers = () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(stallTimer);
      window.clearTimeout(restTimer);
    };
    const canRun = () => !failed && !userPaused && !hidden && !offscreen;
    const giveUp = () => {
      if (failed) return;
      failed = true;
      clearTimers();
      video.pause();
      setPhase('static');
    };
    // Moi vong (va moi lan chay lai sau khi tam ngung) deu chay tu dau, hoa tan tu bieu tuong vao.
    const playFromStart = () => {
      if (!canRun()) return;
      window.clearTimeout(restTimer);
      video.currentTime = 0;
      if (!started) {
        window.clearTimeout(startTimer);
        startTimer = window.setTimeout(giveUp, HERO_VIDEO_START_TIMEOUT_MS);
      }
      try {
        const attempt = video.play() as Promise<void> | undefined;
        // Tam dung khi play() chua xong thi trinh duyet tra AbortError: khong phai loi video.
        attempt?.catch((error: unknown) => {
          if (!isAbort(error)) giveUp();
        });
      } catch {
        giveUp();
      }
    };
    const suspend = () => {
      clearTimers();
      video.pause();
      if (!failed) setPhase('resting');
    };

    const onPlaying = () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(stallTimer);
      if (failed) return;
      if (!canRun()) {
        video.pause();
        return;
      }
      started = true;
      setPhase('playing');
    };
    const onWaiting = () => {
      window.clearTimeout(stallTimer);
      stallTimer = window.setTimeout(giveUp, HERO_VIDEO_STALL_MS);
    };
    const onEnded = () => {
      if (failed) return;
      window.clearTimeout(stallTimer);
      setPhase('resting');
      restTimer = window.setTimeout(playFromStart, HERO_VIDEO_REST_MS);
    };
    const onVisibility = () => {
      hidden = document.visibilityState === 'hidden';
      if (hidden) suspend();
      else playFromStart();
    };
    // Moi nguon deu loi thi su kien error ban o the <source> cuoi, khong o <video>.
    const lastSource = video.querySelector('source:last-of-type');

    video.addEventListener('playing', onPlaying);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', giveUp);
    lastSource?.addEventListener('error', giveUp);
    document.addEventListener('visibilitychange', onVisibility);

    // Cuon qua hero thi khong giai ma video nua. Trinh duyet khong co IntersectionObserver: luon chay.
    const observer =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(([entry]) => {
            const next = !entry.isIntersecting;
            if (next === offscreen) return;
            offscreen = next;
            if (offscreen) suspend();
            else playFromStart();
          })
        : null;
    observer?.observe(slot);

    controlRef.current = {
      pause: () => {
        userPaused = true;
        suspend();
      },
      resume: () => {
        userPaused = false;
        playFromStart();
      },
    };

    video.muted = true;
    if (canRun()) playFromStart();
    else setPhase('resting');

    return () => {
      failed = true;
      clearTimers();
      controlRef.current = null;
      observer?.disconnect();
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('error', giveUp);
      lastSource?.removeEventListener('error', giveUp);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active]);

  const toggle = () => {
    const next = !paused;
    pausedRef.current = next;
    setPaused(next);
    writePaused(next);
    if (next) controlRef.current?.pause();
    else controlRef.current?.resume();
  };

  return (
    <div
      ref={slotRef}
      className={`${className} ${styles.slot}`}
      data-phase={active ? phase : 'static'}
      {...(decorative ? { 'aria-hidden': true } : {})}
    >
      <span
        className={styles.mark}
        {...(decorative ? {} : ({ role: 'img', 'aria-label': label } as const))}
      />
      {active && (
        <video
          ref={videoRef}
          className={styles.video}
          data-testid="hero-video"
          muted
          playsInline
          preload={paused ? 'none' : 'auto'}
          disablePictureInPicture
          aria-hidden="true"
          tabIndex={-1}
        >
          <source src={`${VIDEO_BASE}-${size}.webm`} type="video/webm" />
          <source src={`${VIDEO_BASE}-${size}.mp4`} type="video/mp4" />
        </video>
      )}
      {active && (
        <button
          type="button"
          className={styles.toggle}
          onClick={toggle}
          aria-label={paused ? 'Phát chuyển động biểu tượng' : 'Tạm dừng chuyển động biểu tượng'}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            {paused ? (
              <path d="M3.5 2.2v9.6L11.6 7z" fill="currentColor" />
            ) : (
              <path d="M3.5 2.5h2.2v9H3.5zm4.8 0h2.2v9H8.3z" fill="currentColor" />
            )}
          </svg>
        </button>
      )}
    </div>
  );
}
