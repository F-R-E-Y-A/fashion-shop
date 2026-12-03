import { type FormEvent, useEffect, useState } from 'react';

import { apiRequest } from '@/core';
import { useOptionalAuth } from '@/features/account';
import { ErrorNote, Loading } from '@/ui';

import styles from './ProductSizing.module.css';
import type { BodyMeasurements, FitPreference, SizeRecommendation } from './sizing.types.js';

const PROFILE_PATH = '/users/me/body-profile';
export const GUEST_MEASUREMENTS_KEY = 'freya:sizing:measurements:v1';
const fields = [
  { key: 'heightCm', label: 'Chiều cao (cm)', min: 70, max: 250, required: true },
  { key: 'weightKg', label: 'Cân nặng (kg)', min: 8, max: 350, required: true },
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

function getGuestMeasurements(): BodyMeasurements | null {
  try {
    const saved = localStorage.getItem(GUEST_MEASUREMENTS_KEY);
    const profile = saved ? (JSON.parse(saved) as BodyMeasurements | null) : null;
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
  } catch {
    return null;
  }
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
  onChoose(code: string): void;
}

export function FindMySize({ productId, colorCode, onResult, onEdit, result, onChoose }: Props) {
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

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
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

  async function forget() {
    setBusy(true);
    setStorageError('');
    try {
      if (userId) await request(PROFILE_PATH, { method: 'DELETE' });
      else localStorage.removeItem(GUEST_MEASUREMENTS_KEY);
      setRemember(false);
      setHasProfile(false);
      setValues({});
      setFitPreference('REGULAR');
      setStep(1);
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
          setHasProfile(true);
        } catch {
          setStorageError('Đã tìm cỡ nhưng chưa thể lưu số đo.');
        }
      }
      onResult(recommendation);
    } catch {
      setError('Chưa tìm được cỡ do lỗi kết nối. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  if (loadingProfile) return <Loading label="Đang tải hồ sơ số đo…" />;
  const choice = result?.inStock === false ? result.alternateSizeCode : result?.sizeCode;
  return (
    <div className={styles.wizard}>
      {storageError && <ErrorNote label={storageError} />}
      {result ? (
        <>
          <p role="status">{result.explanation}</p>
          <div className={styles.actions}>
            <button
              type="button"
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
        </>
      ) : (
        <form onSubmit={(event) => void submit(event)} className={styles.wizard}>
          <fieldset disabled={busy} className={styles.fields}>
            <legend>
              {step === 1 ? 'Bước 1 / 2 · Số đo của bạn' : 'Bước 2 / 2 · Kiểu mặc bạn thích'}
            </legend>
            {step === 1 ? (
              fields.map((field) => (
                <label key={field.key}>
                  {field.label}
                  {'required' in field ? '' : ' (tuỳ chọn)'}
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    required={'required' in field}
                    value={values[field.key] ?? ''}
                    onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}
                  />
                </label>
              ))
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
              <button type="button" onClick={() => setStep(1)} disabled={busy}>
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
