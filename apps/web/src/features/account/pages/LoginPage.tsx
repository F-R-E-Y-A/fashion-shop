import { type FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { ApiError } from '@/core';

import { getOAuthProviders, getOAuthUrl } from '../api/index.js';
import { authErrorMessage, readAuthNavigation } from '../auth-form.js';
import { useAuth } from '../AuthProvider.js';
import { AuthField, AuthNotice, AuthSubmitButton, PasswordField } from '../components/AuthForm.js';
import styles from '../components/AuthForm.module.css';
import type { OAuthProviders, OAuthProviderSlug } from '../types.js';

export function LoginPage() {
  const { login, verifyTwoFactor, clearLoginNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const context = readAuthNavigation(location.state);
  const [email, setEmail] = useState(context.email);
  const [password, setPassword] = useState('');
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [oauthPending, setOauthPending] = useState<OAuthProviderSlug | null>(null);
  const [oauthProviders, setOauthProviders] = useState<OAuthProviders>({
    google: false,
    zalo: false,
  });

  useEffect(() => {
    clearLoginNotice();
  }, [clearLoginNotice]);

  useEffect(() => {
    const controller = new AbortController();
    void getOAuthProviders(controller.signal)
      .then((providers) => {
        if (!controller.signal.aborted) {
          setOauthProviders(providers);
        }
      })
      .catch(() => {
        // Neu khong doc duoc cau hinh OAuth thi an nut OAuth, khong chan dang nhap thuong.
      });
    return () => controller.abort();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setUnverifiedEmail(null);
    setIsSubmitting(true);
    try {
      const outcome = await login({ email, password });
      if (outcome.requiresTwoFactor) {
        setChallengeToken(outcome.challengeToken);
        setTwoFactorCode('');
        return;
      }
      navigate(context.from ?? '/');
    } catch (submitError) {
      if (submitError instanceof ApiError && submitError.body.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(email);
      } else {
        setError(authErrorMessage(submitError, 'Email hoặc mật khẩu không đúng.'));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function onSubmitTwoFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challengeToken) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await verifyTwoFactor(challengeToken, twoFactorCode.trim());
      navigate(context.from ?? '/');
    } catch (submitError) {
      setError(
        authErrorMessage(
          submitError,
          'Mã xác thực 2FA hoặc mã khôi phục không đúng hoặc đã hết hạn.',
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function onOAuthClick(provider: OAuthProviderSlug) {
    setError(null);
    setOauthPending(provider);
    try {
      const { url } = await getOAuthUrl(provider, context.from ?? undefined);
      window.location.assign(url);
    } catch (oauthError) {
      setError(
        authErrorMessage(
          oauthError,
          `Không thể khởi tạo đăng nhập bằng ${provider === 'google' ? 'Google' : 'Zalo'}.`,
        ),
      );
      setOauthPending(null);
    }
  }

  if (challengeToken) {
    return (
      <section className={styles.page}>
        <h1>Xác thực 2 bước (2FA)</h1>
        <p className={styles.intro}>
          Tài khoản <strong>{email}</strong> đang bật bảo mật 2 lớp. Nhập mã TOTP 6 chữ số từ ứng
          dụng Authenticator hoặc một mã khôi phục (XXXX-XXXX).
        </p>
        <form className={styles.form} onSubmit={onSubmitTwoFactor} aria-busy={isSubmitting}>
          <AuthField
            id="login-2fa-code"
            name="code"
            label="Mã xác thực 2FA hoặc mã khôi phục"
            type="text"
            value={twoFactorCode}
            onChange={(event) => setTwoFactorCode(event.target.value)}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="123456 hoặc XXXX-XXXX"
            disabled={isSubmitting}
            required
          />
          <AuthNotice message={error} />
          <AuthSubmitButton pending={isSubmitting} pendingLabel="Đang xác thực…">
            Xác nhận đăng nhập
          </AuthSubmitButton>
          <button
            type="button"
            className={styles.secondary}
            disabled={isSubmitting}
            onClick={() => {
              setChallengeToken(null);
              setTwoFactorCode('');
              setError(null);
            }}
          >
            Quay lại nhập mật khẩu
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <h1>Đăng nhập</h1>
      <p className={styles.intro}>Đăng nhập bằng email và mật khẩu để tiếp tục.</p>
      {context.notice && !error && (
        <p className={styles.status} role="status">
          {context.notice}
        </p>
      )}
      <form className={styles.form} onSubmit={onSubmit} aria-busy={isSubmitting}>
        <AuthField
          id="login-email"
          name="email"
          label="Email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          disabled={isSubmitting}
          required
        />
        <PasswordField
          id="login-password"
          name="password"
          label="Mật khẩu"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          disabled={isSubmitting}
          required
        />
        <AuthNotice message={error} />
        {unverifiedEmail && (
          <AuthNotice message="Email chưa được xác thực.">
            <Link to="/xac-thuc-email" state={{ email: unverifiedEmail, from: context.from }}>
              Xác thực ngay
            </Link>
          </AuthNotice>
        )}
        <AuthSubmitButton pending={isSubmitting} pendingLabel="Đang đăng nhập…">
          Đăng nhập
        </AuthSubmitButton>
      </form>

      {(oauthProviders.google || oauthProviders.zalo) && (
        <>
          <div className={styles.oauthDivider} aria-hidden="true">
            <span>Hoặc đăng nhập nhanh</span>
          </div>
          <div className={styles.oauthStack}>
            {oauthProviders.google && (
              <button
                type="button"
                className={styles.secondary}
                disabled={isSubmitting || oauthPending !== null}
                onClick={() => void onOAuthClick('google')}
              >
                {oauthPending === 'google' ? 'Đang chuyển tới Google…' : 'Tiếp tục với Google'}
              </button>
            )}
            {oauthProviders.zalo && (
              <button
                type="button"
                className={styles.secondary}
                disabled={isSubmitting || oauthPending !== null}
                onClick={() => void onOAuthClick('zalo')}
              >
                {oauthPending === 'zalo' ? 'Đang chuyển tới Zalo…' : 'Tiếp tục với Zalo'}
              </button>
            )}
          </div>
        </>
      )}

      <p className={styles.navigation}>
        <Link to="/quen-mat-khau">Quên mật khẩu?</Link>
      </p>
      <p className={styles.navigation}>
        Mua không cần tài khoản? <Link to="/tra-cuu-don">Tra cứu đơn hàng</Link>
      </p>
      <p className={styles.navigation}>
        Chưa có tài khoản?{' '}
        <Link to="/register" state={{ email, from: context.from }}>
          Đăng ký
        </Link>
      </p>
    </section>
  );
}
