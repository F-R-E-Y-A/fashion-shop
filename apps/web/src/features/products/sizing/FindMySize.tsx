import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Link, useInRouterContext, useLocation } from 'react-router-dom';

import { apiRequest } from '@/core';
import { useOptionalAuth } from '@/features/account';
import { ErrorNote, Loading } from '@/ui';

import styles from './ProductSizing.module.css';
import type { BodyMeasurements, FitPreference, SizeRecommendation } from './sizing.types.js';

const PROFILE_PATH = '/users/me/body-profile';
export const GUEST_MEASUREMENTS_KEY = 'freya:sizing:measurements:v1';
/**
 * ADR-238 quyen loi 4: khach bam "Dang nhap de luu so do" thi so do vua nhap cho o day (chi trong the)
 * toi khi dang nhap xong va bang co mo lai; luu vao ho so xong moi xoa.
 */
export const PENDING_SAVE_KEY = 'freya:sizing:pending-save:v1';
/** Thanh keo chi phu khoang so do pho bien; o nhap so van nhan du khoang may chu cho phep. */
const fields = [
  {
    key: 'heightCm',
    label: 'Chiều cao (cm)',
    min: 70,
    max: 250,
    required: true,
    range: { min: 140, max: 195, start: 160, unit: 'cm', name: 'chiều cao' },
  },
  {
    key: 'weightKg',
    label: 'Cân nặng (kg)',
    min: 8,
    max: 350,
    required: true,
    range: { min: 38, max: 110, start: 55, unit: 'kg', name: 'cân nặng' },
  },
  { key: 'chestCm', label: 'Vòng ngực (cm)', min: 35, max: 250 },
  { key: 'waistCm', label: 'Vòng eo (cm)', min: 35, max: 250 },
  { key: 'hipCm', label: 'Vòng hông (cm)', min: 35, max: 250 },
] as const;
const preferences: { value: FitPreference; label: string }[] = [
  { value: 'TIGHT', label: 'Ôm' },
  { value: 'REGULAR', label: 'Vừa' },
  { value: 'LOOSE', label: 'Rộng' },
];
type Values = Partial<Record<(typeof fields)[number]['key'], string>>;
/** Goi y theo thanh keo goi sau khi khach ngung keo chung nay (ms). */
export const LIVE_DELAY_MS = 300;

/** So nguyen nam trong khoang cua truong; khong thi null (chua nhap hoac sai). */
function measured(value: string | undefined, min: number, max: number): number | null {
  if (!value) return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : null;
}

function validMeasurements(profile: BodyMeasurements | null | undefined): BodyMeasurements | null {
  if (
    !profile ||
    !fields.every(({ key, min, max, ...field }) => {
      const value = profile[key];
      return (
        (value === null && !('required' in field)) ||
        (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max)
      );
    })
  )
    return null;
  return profile;
}

function getGuestMeasurements(): BodyMeasurements | null {
  try {
    const saved = localStorage.getItem(GUEST_MEASUREMENTS_KEY);
    return validMeasurements(saved ? (JSON.parse(saved) as BodyMeasurements | null) : null);
  } catch {
    return null;
  }
}

interface PendingSave {
  productId: string;
  measurements: BodyMeasurements;
}

function readPendingSave(): PendingSave | null {
  try {
    const saved = sessionStorage.getItem(PENDING_SAVE_KEY);
    const pending = saved ? (JSON.parse(saved) as PendingSave) : null;
    const measurements = validMeasurements(pending?.measurements);
    return pending && measurements ? { productId: pending.productId, measurements } : null;
  } catch {
    return null;
  }
}

/** So do moi da luu hay khach da xoa so do: bo so do cu dang cho, neu khong lan mo sau se ghi de. */
function clearPendingSave() {
  try {
    sessionStorage.removeItem(PENDING_SAVE_KEY);
  } catch {
    // trinh duyet chan storage: khong co gi de xoa
  }
}

/** Trang chi tiet mo san bang co khi vua dang nhap de luu so do cho san pham nay. */
export function hasPendingSizingSave(productId: string): boolean {
  return readPendingSave()?.productId === productId;
}

/** Link dang nhap, chi ve trong Router (bai kiem bang co render khong co Router). */
function LoginToSave({ onSave }: { onSave(): void }) {
  const location = useLocation();
  return (
    <Link
      className={styles.secondary}
      to="/login"
      state={{ from: `${location.pathname}${location.search}` }}
      onClick={onSave}
    >
      Đăng nhập để lưu số đo vào tài khoản
    </Link>
  );
}

function profileValues(profile: BodyMeasurements | null): Values {
  return Object.fromEntries(fields.map(({ key }) => [key, String(profile?.[key] ?? '')]));
}

interface Props {
  productId: string;
  colorCode: string | null;
  onResult(result: SizeRecommendation): void;
  onEdit(): void;
  result: SizeRecommendation | null;
  /** Goi y tam theo thanh keo (chua luu ho so); null khi chua keo hoac so do vua doi tay. */
  live: SizeRecommendation | null;
  onLive(result: SizeRecommendation | null): void;
  onChoose(code: string): void;
}

export function FindMySize({
  productId,
  colorCode,
  onResult,
  onEdit,
  result,
  live,
  onLive,
  onChoose,
}: Props) {
  const fieldId = useId();
  const auth = useOptionalAuth();
  const userId = auth?.user?.id;
  const request = userId ? auth.authenticatedRequest : apiRequest;
  const [guest] = useState(() => (userId ? null : getGuestMeasurements()));
  const [values, setValues] = useState<Values>(() => profileValues(guest));
  const [fitPreference, setFitPreference] = useState<FitPreference>(
    guest?.fitPreference ?? 'REGULAR',
  );
  const [step, setStep] = useState(1);
  const [hasProfile, setHasProfile] = useState(Boolean(guest));
  const [remember, setRemember] = useState(Boolean(guest));
  const [loadingProfile, setLoadingProfile] = useState(Boolean(userId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState('');
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [submitted, setSubmitted] = useState<BodyMeasurements | null>(null);
  const inRouter = useInRouterContext();
  const liveTimer = useRef<number | undefined>(undefined);
  const liveRequest = useRef<AbortController | null>(null);

  // Roi khoi (dong muc, doi mau) thi bo hen gio va huy yeu cau goi y dang cho.
  useEffect(
    () => () => {
      window.clearTimeout(liveTimer.current);
      liveRequest.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    // ADR-238 quyen loi 4: vua dang nhap tu nut "luu so do" thi luu so do da nhap thay vi doc ho so.
    // Chi xoa y dinh khi PUT thanh cong: StrictMode chay effect hai lan, lan dau bi huy.
    const pending = readPendingSave();
    if (pending) {
      void request(PROFILE_PATH, {
        method: 'PUT',
        body: { ...pending.measurements, consent: true },
        signal: controller.signal,
      })
        .then(() => {
          if (controller.signal.aborted) return;
          sessionStorage.removeItem(PENDING_SAVE_KEY);
          setValues(profileValues(pending.measurements));
          setFitPreference(pending.measurements.fitPreference ?? 'REGULAR');
          setHasProfile(true);
          setRemember(true);
          setSavedNotice('Đã lưu số đo vào tài khoản. Lần sau mở bảng cỡ là có gợi ý ngay.');
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setStorageError('Chưa lưu được số đo vào tài khoản. Bạn vẫn có thể nhập lại.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingProfile(false);
        });
      return () => controller.abort();
    }
    void request<{ profile: BodyMeasurements | null }>(PROFILE_PATH, { signal: controller.signal })
      .then(({ profile }) => {
        if (controller.signal.aborted) return;
        setValues(profileValues(profile));
        setFitPreference(profile?.fitPreference ?? 'REGULAR');
        setHasProfile(Boolean(profile));
        setRemember(Boolean(profile));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStorageError('Không tải được hồ sơ. Bạn vẫn có thể nhập số đo.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingProfile(false);
      });
    return () => controller.abort();
  }, [request, userId]);

  /** Bo goi y tam dang cho (hen gio va yeu cau dang chay). */
  function cancelLive() {
    window.clearTimeout(liveTimer.current);
    liveRequest.current?.abort();
    liveRequest.current = null;
    setLiveBusy(false);
  }

  /**
   * Keo thanh: ghi so vao o nhap ngay, roi goi y cung API va cung kieu mac (fitPreference) nhu nut
   * "Xem goi y" sau LIVE_DELAY_MS ke tu lan keo cuoi; lan keo moi huy yeu cau cu. Khong luu ho so:
   * luu chi khi khach dong y o buoc 2. Can du chieu cao va can nang moi goi.
   */
  function drag(key: 'heightCm' | 'weightKg', value: string) {
    const next = { ...values, [key]: value };
    setValues(next);
    cancelLive();
    setLiveError('');
    const heightCm = measured(next.heightCm, 70, 250);
    const weightKg = measured(next.weightKg, 8, 350);
    if (heightCm === null || weightKg === null) return;
    liveTimer.current = window.setTimeout(() => {
      const controller = new AbortController();
      liveRequest.current = controller;
      setLiveBusy(true);
      request<SizeRecommendation>('/size-recommendations', {
        method: 'POST',
        body: {
          productId,
          colorCode: colorCode ?? undefined,
          measurements: {
            heightCm,
            weightKg,
            fitPreference,
            chestCm: measured(next.chestCm, 35, 250),
            waistCm: measured(next.waistCm, 35, 250),
            hipCm: measured(next.hipCm, 35, 250),
          },
        },
        signal: controller.signal,
      })
        .then((recommendation) => {
          if (!controller.signal.aborted) onLive(recommendation);
        })
        .catch(() => {
          if (!controller.signal.aborted) setLiveError('Chưa tìm được cỡ do lỗi kết nối.');
        })
        .finally(() => {
          if (liveRequest.current === controller) {
            liveRequest.current = null;
            setLiveBusy(false);
          }
        });
    }, LIVE_DELAY_MS);
  }

  /** Go tay vao o nhap: goi y tam khong con dung voi so moi, bo di cho toi lan keo hay lan gui sau. */
  function typeValue(key: (typeof fields)[number]['key'], value: string) {
    setValues({ ...values, [key]: value });
    if (key === 'heightCm' || key === 'weightKg') {
      cancelLive();
      setLiveError('');
      if (live) onLive(null);
    }
  }

  async function forget() {
    setBusy(true);
    setStorageError('');
    try {
      if (userId) await request(PROFILE_PATH, { method: 'DELETE' });
      else localStorage.removeItem(GUEST_MEASUREMENTS_KEY);
      clearPendingSave();
      setRemember(false);
      setHasProfile(false);
      setValues({});
      setFitPreference('REGULAR');
      setStep(1);
      cancelLive();
      onLive(null);
      onEdit();
    } catch {
      setStorageError('Chưa xóa được số đo đã lưu. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) {
      setStep(2);
      return;
    }
    if (busy) return;
    cancelLive();
    setBusy(true);
    setError('');
    setStorageError('');
    const measurements = {
      heightCm: Number(values.heightCm),
      weightKg: Number(values.weightKg),
      fitPreference,
      chestCm: values.chestCm ? Number(values.chestCm) : null,
      waistCm: values.waistCm ? Number(values.waistCm) : null,
      hipCm: values.hipCm ? Number(values.hipCm) : null,
    };
    setSubmitted(measurements);
    try {
      const recommendation = await request<SizeRecommendation>('/size-recommendations', {
        method: 'POST',
        body: { productId, colorCode: colorCode ?? undefined, measurements },
      });
      if (remember) {
        try {
          if (userId)
            await request(PROFILE_PATH, {
              method: 'PUT',
              body: { ...measurements, consent: true },
            });
          else localStorage.setItem(GUEST_MEASUREMENTS_KEY, JSON.stringify(measurements));
          clearPendingSave();
          setHasProfile(true);
        } catch {
          setStorageError('Đã tìm cỡ nhưng chưa thể lưu số đo.');
        }
      }
      onLive(null);
      onResult(recommendation);
    } catch {
      setError('Chưa tìm được cỡ do lỗi kết nối. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  if (loadingProfile) return <Loading label="Đang tải hồ sơ số đo…" />;
  const choice = result?.inStock === false ? result.alternateSizeCode : result?.sizeCode;
  const liveChoice = live?.inStock === false ? live.alternateSizeCode : live?.sizeCode;
  return (
    <div className={styles.wizard}>
      {storageError && <ErrorNote label={storageError} />}
      {savedNotice && (
        <p role="status" className={styles.result}>
          {savedNotice}
        </p>
      )}
      {result ? (
        <>
          <p role="status" className={styles.result}>
            {result.explanation}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setStep(1);
                onEdit();
              }}
            >
              Sửa số đo
            </button>
            {choice && (
              <button type="button" className={styles.primary} onClick={() => onChoose(choice)}>
                Chọn cỡ {choice}
              </button>
            )}
          </div>
          {!userId && inRouter && submitted && (
            <div className={styles.saveToAccount}>
              <LoginToSave
                onSave={() =>
                  sessionStorage.setItem(
                    PENDING_SAVE_KEY,
                    JSON.stringify({ productId, measurements: submitted } satisfies PendingSave),
                  )
                }
              />
              <span className={styles.saveHint}>Lần sau mở bảng cỡ là có gợi ý ngay.</span>
            </div>
          )}
        </>
      ) : (
        <form onSubmit={(event) => void submit(event)} className={styles.wizard}>
          <fieldset disabled={busy} className={styles.fields}>
            <legend>
              {step === 1 ? 'Bước 1 / 2 · Số đo của bạn' : 'Bước 2 / 2 · Kiểu mặc bạn thích'}
            </legend>
            {step === 1 ? (
              <>
                {fields.map((field) =>
                  'range' in field ? (
                    <div key={field.key} className={styles.measure}>
                      <label htmlFor={`${fieldId}-${field.key}`}>{field.label}</label>
                      <div className={styles.measureRow}>
                        <input
                          type="range"
                          className={styles.range}
                          min={field.range.min}
                          max={field.range.max}
                          step={1}
                          value={Math.min(
                            Math.max(
                              measured(values[field.key], field.min, field.max) ??
                                field.range.start,
                              field.range.min,
                            ),
                            field.range.max,
                          )}
                          aria-label={`Kéo chọn ${field.range.name}`}
                          aria-valuetext={
                            values[field.key]
                              ? `${values[field.key]} ${field.range.unit}`
                              : 'Chưa nhập'
                          }
                          onChange={(event) => drag(field.key, event.target.value)}
                        />
                        <input
                          id={`${fieldId}-${field.key}`}
                          type="number"
                          min={field.min}
                          max={field.max}
                          required
                          value={values[field.key] ?? ''}
                          onChange={(event) => typeValue(field.key, event.target.value)}
                        />
                      </div>
                    </div>
                  ) : (
                    <label key={field.key}>
                      <span>
                        {field.label}
                        <span className={styles.optional}> (tuỳ chọn)</span>
                      </span>
                      <input
                        type="number"
                        min={field.min}
                        max={field.max}
                        value={values[field.key] ?? ''}
                        onChange={(event) => typeValue(field.key, event.target.value)}
                      />
                    </label>
                  ),
                )}
                <div className={styles.live} aria-live="polite">
                  {liveBusy ? (
                    <p>Đang tìm cỡ theo số đo…</p>
                  ) : liveError ? (
                    <p className={styles.liveError}>{liveError}</p>
                  ) : live ? (
                    <>
                      <p>{live.explanation}</p>
                      {liveChoice && (
                        <button
                          type="button"
                          className={styles.secondary}
                          onClick={() => onChoose(liveChoice)}
                        >
                          Chọn cỡ {liveChoice}
                        </button>
                      )}
                    </>
                  ) : (
                    <p className={styles.liveHint}>
                      Kéo hai thanh theo chiều cao và cân nặng để xem cỡ gợi ý ngay.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className={styles.fitChoices}>
                  {preferences.map(({ value, label }) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="fitPreference"
                        value={value}
                        checked={fitPreference === value}
                        onChange={() => setFitPreference(value)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <label className={styles.consent}>
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  {userId
                    ? 'Tôi đồng ý lưu số đo vào tài khoản để dùng lại khi tìm cỡ.'
                    : 'Nhớ số đo trên thiết bị này.'}
                </label>
              </>
            )}
          </fieldset>
          {error && <ErrorNote label={error} />}
          <div className={styles.actions}>
            {step === 2 && (
              <button
                type="button"
                className={styles.secondary}
                onClick={() => setStep(1)}
                disabled={busy}
              >
                Quay lại
              </button>
            )}
            <button className={styles.primary} disabled={busy} type="submit">
              {step === 1 ? 'Tiếp tục' : busy ? 'Đang tìm cỡ…' : 'Xem gợi ý'}
            </button>
          </div>
        </form>
      )}
      {hasProfile && (
        <button
          type="button"
          className={styles.forget}
          disabled={busy}
          onClick={() => void forget()}
        >
          Xóa số đo đã lưu
        </button>
      )}
    </div>
  );
}
