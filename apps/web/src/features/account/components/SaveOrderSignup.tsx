import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ApiError } from '@/core';

import { getOAuthProviders, getOAuthUrl, register } from '../api/index.js';
import { authErrorMessage, normalizeEmail, validateEmail, validatePassword } from '../auth-form.js';
import type { OAuthProviders, OAuthProviderSlug } from '../types.js';
import { AuthField, AuthSubmitButton, PasswordField, PasswordRequirements } from './AuthForm.js';
import styles from './AuthForm.module.css';

/**
 * Tao tai khoan ngay tren trang cam on cua don khach (ADR-238 quyen loi 2). Baymard: email la ten dang
 * nhap thi chi mot o mat khau, email dien san tu don. Dang ky xong sang trang xac minh email; xac minh,
 * dang nhap roi ve `from` (danh sach don), noi web goi gan don khach vao tai khoan (ADR-236).
 */
export function SaveOrderSignup({
  defaultEmail = '',
  from,
  submitLabel,
}: {
  defaultEmail?: string;
  from: string;
  submitLabel: string;
}) {
  const navigate = useNavigate();
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [pending, setPending] = useState(false);
  const [oauthPending, setOauthPending] = useState<OAuthProviderSlug | null>(null);
  const [providers, setProviders] = useState<OAuthProviders>({ google: false, zalo: false });
  const submitting = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    getOAuthProviders(controller.signal)
      .then(setProviders)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const next = { email: validateEmail(email), password: validatePassword(password) };
    setErrors(next);
    setError(null);
    setDuplicate(false);
    if (next.email || next.password) return;
    submitting.current = true;
    setPending(true);
    try {
      const result = await register({ email: normalizeEmail(email), password });
      setPassword('');
      navigate('/xac-thuc-email', {
        state: { email: result.email, from, resendAvailableAt: Date.now() + 60_000 },
      });
    } catch (submitError) {
      if (submitError instanceof ApiError && submitError.body.code === 'EMAIL_ALREADY_EXISTS') {
        setDuplicate(true);
      } else {
        setError(authErrorMessage(submitError, 'Không thể tạo tài khoản. Hãy thử lại.'));
      }
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  async function onOAuth(provider: OAuthProviderSlug) {
    setError(null);
    setOauthPending(provider);
    try {
      const { url } = await getOAuthUrl(provider, from);
      window.location.assign(url);
    } catch (oauthError) {
      setError(
        authErrorMessage(
          oauthError,
          `Không thể mở đăng nhập bằng ${provider === 'google' ? 'Google' : 'Zalo'}.`,
        ),
      );
      setOauthPending(null);
    }
  }

  const busy = pending || oauthPending !== null;
  return (
    <div className={styles.compact}>
      <form
        className={styles.form}
        noValidate
        onSubmit={onSubmit}
        aria-label="Lưu đơn vào tài khoản"
      >
        <AuthField
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          disabled={busy}
          value={email}
          error={errors.email}
          onChange={(event) => {
            setEmail(event.target.value);
            setDuplicate(false);
          }}
        />
        <PasswordField
          name="password"
          label="Mật khẩu"
          autoComplete="new-password"
          required
          disabled={busy}
          value={password}
          error={errors.password}
          aria-describedby="save-order-password-requirements"
          onChange={(event) => setPassword(event.target.value)}
        />
        <PasswordRequirements id="save-order-password-requirements" password={password} />
        {duplicate && (
          <p className={styles.notice} role="alert">
            Email này đã có tài khoản.{' '}
            <Link to="/login" state={{ email: normalizeEmail(email), from }}>
              Đăng nhập
            </Link>{' '}
            để lưu đơn.
          </p>
        )}
        {error && (
          <p className={styles.notice} role="alert">
            {error}
          </p>
        )}
        <AuthSubmitButton pending={pending} pendingLabel="Đang tạo tài khoản…" disabled={busy}>
          {submitLabel}
        </AuthSubmitButton>
      </form>
      {(providers.google || providers.zalo) && (
        <div className={styles.oauthStack}>
          {providers.google && (
            <button
              type="button"
              className={styles.secondary}
              disabled={busy}
              onClick={() => void onOAuth('google')}
            >
              {oauthPending === 'google' ? 'Đang chuyển tới Google…' : 'Tiếp tục với Google'}
            </button>
          )}
          {providers.zalo && (
            <button
              type="button"
              className={styles.secondary}
              disabled={busy}
              onClick={() => void onOAuth('zalo')}
            >
              {oauthPending === 'zalo' ? 'Đang chuyển tới Zalo…' : 'Tiếp tục với Zalo'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
