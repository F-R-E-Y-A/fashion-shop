import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { authErrorMessage, safeReturnLocation } from '../auth-form.js';
import { useAuth } from '../AuthProvider.js';
import { AuthField, AuthNotice, AuthSubmitButton } from '../components/AuthForm.js';
import styles from '../components/AuthForm.module.css';
import type { OAuthProviderSlug } from '../types.js';

export function OAuthCallbackPage() {
  const { provider } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeOAuthLogin, verifyTwoFactor } = useAuth();

  const [error, setError] = useState<string | null>(null);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [redirectTo, setRedirectTo] = useState<string>('/');
  const [code, setCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const startedRef = useRef(false);

  const normalizedProvider: OAuthProviderSlug | null =
    provider === 'google' || provider === 'zalo' ? provider : null;
  const oauthError = searchParams.get('error');
  const authCode = searchParams.get('code');
  const state = searchParams.get('state');
  const paramError = oauthError
    ? 'Bạn đã hủy hoặc từ chối đăng nhập từ nhà cung cấp.'
    : !normalizedProvider || !authCode || !state
      ? 'Liên kết callback OAuth không hợp lệ hoặc thiếu tham số.'
      : null;

  useEffect(() => {
    // Xoa ?code=...&state=... khoi thanh dia chi va lich su trinh duyet ngay sau khi doc tham so.
    if (window.location.search) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    if (startedRef.current || paramError || !normalizedProvider || !authCode || !state) return;
    startedRef.current = true;

    void completeOAuthLogin(normalizedProvider, authCode, state)
      .then((outcome) => {
        const dest = safeReturnLocation(outcome.redirect) ?? '/';
        if (outcome.requiresTwoFactor) {
          setChallengeToken(outcome.challengeToken);
          setRedirectTo(dest);
          return;
        }
        navigate(dest, { replace: true });
      })
      .catch((err) => {
        setError(authErrorMessage(err, 'Không thể hoàn tất đăng nhập OAuth. Vui lòng thử lại.'));
      });
  }, [authCode, completeOAuthLogin, navigate, normalizedProvider, paramError, state]);

  const displayError = error ?? paramError;

  async function onSubmitTwoFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challengeToken) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await verifyTwoFactor(challengeToken, code.trim());
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(authErrorMessage(err, 'Mã xác thực 2FA hoặc mã khôi phục không đúng.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (challengeToken) {
    return (
      <section className={styles.page}>
        <h1>Xác thực 2 bước (2FA)</h1>
        <p className={styles.intro}>
          Nhập mã TOTP 6 chữ số từ ứng dụng Authenticator hoặc mã khôi phục để hoàn tất đăng nhập.
        </p>
        <form className={styles.form} onSubmit={onSubmitTwoFactor} aria-busy={isSubmitting}>
          <AuthField
            id="oauth-2fa-code"
            name="code"
            label="Mã xác thực 2FA hoặc mã khôi phục"
            type="text"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="one-time-code"
            required
            disabled={isSubmitting}
          />
          <AuthNotice message={error} />
          <AuthSubmitButton pending={isSubmitting} pendingLabel="Đang xác thực…">
            Xác nhận
          </AuthSubmitButton>
        </form>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <h1>Đăng nhập {normalizedProvider === 'zalo' ? 'Zalo' : 'Google'}</h1>
      {displayError ? (
        <>
          <AuthNotice message={displayError} />
          <p className={styles.navigation}>
            <Link to="/login">Quay lại trang đăng nhập</Link>
          </p>
        </>
      ) : (
        <p className={styles.intro} role="status">
          Đang hoàn tất đăng nhập…
        </p>
      )}
    </section>
  );
}
