import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { ApiError } from '@/core';

import { forgotPassword, resetPassword, verifyPasswordResetOtp } from '../api/index.js';
import {
  authErrorMessage,
  OTP_ERROR_MESSAGES,
  passwordRequirements,
  validatePassword,
} from '../auth-form.js';
import styles from '../components/AuthForm.module.css';

interface ResetPasswordLocationState {
  email?: string;
  fromForgot?: boolean;
  resendAvailableAt?: number;
  step?: 'otp' | 'password';
}

export function ResetPasswordPage() {
  const location = useLocation() as { pathname: string; state?: ResetPasswordLocationState };
  const navigate = useNavigate();

  const [email, setEmail] = useState(location.state?.email ?? '');
  const [isEditingEmail, setIsEditingEmail] = useState(!location.state?.email);
  const [step, setStep] = useState<'otp' | 'password'>(() =>
    location.state?.step === 'password' ? 'password' : 'otp',
  );
  const requestGenRef = useRef(0);
  const activeEmailRef = useRef((location.state?.email ?? '').trim().toLowerCase());

  // Step 2 (OTP) state
  const [code, setCode] = useState('');
  const [resendDeadline, setResendDeadline] = useState(location.state?.resendAvailableAt ?? 0);
  const [now, setNow] = useState(() => Date.now());
  const [isResending, setIsResending] = useState(false);

  // Step 3 (New password) state - resetToken is held ONLY in React state memory
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Common UI state
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    location.state?.fromForgot
      ? 'Nếu email tồn tại và đủ điều kiện, mã đặt lại mật khẩu đã được gửi.'
      : null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReset, setIsReset] = useState(false);

  // Resend cooldown timer
  useEffect(() => {
    if (!resendDeadline) return;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendDeadline) window.clearInterval(interval);
    }, 1_000);
    return () => window.clearInterval(interval);
  }, [resendDeadline]);

  const remainingSeconds = Math.max(0, Math.ceil((resendDeadline - now) / 1_000));

  function syncLocationStep(nextStep: 'otp' | 'password', nextEmail?: string) {
    navigate(location.pathname, {
      replace: true,
      state: {
        ...location.state,
        email: nextEmail ?? email.trim().toLowerCase(),
        step: nextStep,
      },
    });
  }

  function handleEmailChange(nextEmail: string) {
    requestGenRef.current += 1;
    const normalized = nextEmail.trim().toLowerCase();
    activeEmailRef.current = normalized;
    setEmail(nextEmail);
    setResetToken(null);
    setCode('');
    setError(null);
    setStatusMessage(null);
    setIsSubmitting(false);
    setIsResending(false);
    setResendDeadline(0);
    if (step !== 'otp') {
      setStep('otp');
      syncLocationStep('otp', normalized);
    }
  }

  async function onResend() {
    const trimmedEmail = email.trim().toLowerCase();
    if (isResending || isSubmitting || remainingSeconds > 0 || !trimmedEmail) return;
    const gen = requestGenRef.current;
    activeEmailRef.current = trimmedEmail;
    setError(null);
    setIsResending(true);
    try {
      await forgotPassword(trimmedEmail);
      if (requestGenRef.current !== gen || activeEmailRef.current !== trimmedEmail) return;
      const deadline = Date.now() + 60_000;
      setResendDeadline(deadline);
      setNow(Date.now());
      setStatusMessage('Nếu email tồn tại và đủ điều kiện, mã đặt lại mật khẩu đã được gửi.');
    } catch {
      if (requestGenRef.current !== gen || activeEmailRef.current !== trimmedEmail) return;
      setError('Không thể gửi lại mã lúc này. Vui lòng thử lại sau.');
    } finally {
      if (requestGenRef.current === gen && activeEmailRef.current === trimmedEmail) {
        setIsResending(false);
      }
    }
  }

  async function onVerifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || isResending) return;
    setError(null);
    setStatusMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError('Vui lòng nhập email.');
      return;
    }
    if (code.length !== 6) {
      setError('Mã xác thực gồm 6 chữ số.');
      return;
    }

    const gen = requestGenRef.current;
    activeEmailRef.current = trimmedEmail;
    setIsSubmitting(true);
    try {
      const response = await verifyPasswordResetOtp(trimmedEmail, code);
      if (requestGenRef.current !== gen || activeEmailRef.current !== trimmedEmail) return;
      setResetToken(response.resetToken);
      setCode('');
      setStep('password');
      syncLocationStep('password', trimmedEmail);
    } catch (submitError) {
      if (requestGenRef.current !== gen || activeEmailRef.current !== trimmedEmail) return;
      const errCode = submitError instanceof ApiError ? submitError.body.code : undefined;
      if (errCode && Object.hasOwn(OTP_ERROR_MESSAGES, errCode)) {
        setError(OTP_ERROR_MESSAGES[errCode]!);
      } else {
        setError(
          authErrorMessage(
            submitError,
            'Mã xác thực không đúng hoặc đã hết hạn. Hãy kiểm tra lại email và mã, hoặc bấm gửi lại mã mới.',
          ),
        );
      }
    } finally {
      if (requestGenRef.current === gen && activeEmailRef.current === trimmedEmail) {
        setIsSubmitting(false);
      }
    }
  }

  async function onResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    const validationMsg = validatePassword(newPassword);
    if (validationMsg) {
      setError(validationMsg);
      return;
    }

    if (!resetToken) {
      setError('Phiên làm việc đã hết hạn hoặc trang đã được tải lại. Vui lòng yêu cầu mã mới.');
      return;
    }

    setIsSubmitting(true);
    try {
      await resetPassword(resetToken, newPassword);
      setResetToken(null);
      setIsReset(true);
    } catch (submitError) {
      const errCode = submitError instanceof ApiError ? submitError.body.code : undefined;
      if (errCode === 'RESET_GRANT_STALE') {
        setError('Trạng thái tài khoản hoặc mật khẩu đã thay đổi. Vui lòng yêu cầu mã mới.');
        setResetToken(null);
        setStep('otp');
        syncLocationStep('otp');
      } else if (errCode === 'RESET_GRANT_EXPIRED') {
        setError('Phiên đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu mã mới.');
        setResetToken(null);
        setStep('otp');
        syncLocationStep('otp');
      } else if (errCode === 'RESET_GRANT_EXHAUSTED') {
        setError('Yêu cầu đặt lại mật khẩu đã được sử dụng. Vui lòng yêu cầu mã mới.');
        setResetToken(null);
        setStep('otp');
        syncLocationStep('otp');
      } else if (errCode === 'RESET_GRANT_INVALID') {
        setError('Phiên đặt lại mật khẩu không hợp lệ. Vui lòng yêu cầu mã mới.');
        setResetToken(null);
        setStep('otp');
        syncLocationStep('otp');
      } else {
        setError(
          authErrorMessage(
            submitError,
            'Không thể đặt lại mật khẩu. Hãy kiểm tra lại thông tin và thử lại.',
          ),
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isReset) {
    return (
      <section className={styles.page}>
        <h1>Đặt lại mật khẩu</h1>
        <p className={styles.status} role="status">
          Mật khẩu đã được đặt lại thành công. Hãy đăng nhập bằng mật khẩu mới.
        </p>
        <button
          type="button"
          className={styles.primary}
          onClick={() => navigate('/login', { state: { email } })}
        >
          Đăng nhập ngay
        </button>
      </section>
    );
  }

  // Step 3 with lost grant (page reload / F5)
  if (step === 'password' && !resetToken) {
    return (
      <section className={styles.page}>
        <h1>Đặt lại mật khẩu</h1>
        <p className={`${styles.notice} ${styles.errorNotice}`} role="alert">
          Phiên làm việc đã hết hạn hoặc trang đã được tải lại. Vui lòng yêu cầu mã mới.
        </p>
        <button
          type="button"
          className={`${styles.primary} ${styles.spaced}`}
          disabled={isResending || isSubmitting || remainingSeconds > 0 || !email.trim()}
          onClick={async () => {
            await onResend();
            setStep('otp');
            syncLocationStep('otp');
          }}
        >
          {isResending
            ? 'Đang gửi yêu cầu…'
            : remainingSeconds > 0
              ? `Gửi lại sau ${remainingSeconds}s`
              : 'Yêu cầu mã mới'}
        </button>
        <p className={styles.navigation}>
          <Link to="/quen-mat-khau">Quay lại trang quên mật khẩu</Link>
        </p>
      </section>
    );
  }

  // Step 3: Enter new password
  if (step === 'password') {
    return (
      <section className={styles.page}>
        <h1>Đặt lại mật khẩu</h1>
        <p className={styles.intro}>
          Nhập mật khẩu mới cho tài khoản <strong>{email}</strong>
        </p>
        <form className={styles.form} onSubmit={onResetPassword}>
          <label className={styles.wrapLabel}>
            Mật khẩu mới
            <div className={styles.inputRow}>
              <input
                className={`${styles.input} ${styles.withAction}`}
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                className={styles.toggle}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
              >
                {showPassword ? 'Ẩn' : 'Hiện'}
              </button>
            </div>
          </label>

          <div className={`${styles.requirements} ${styles.requirementsFlush}`}>
            <p>Mật khẩu cần đáp ứng:</p>
            <ul>
              {passwordRequirements(newPassword).map(({ label, met }) => (
                <li key={label} data-met={met}>
                  <span aria-hidden="true">{met ? '✓ ' : '○ '}</span>
                  {label}
                </li>
              ))}
            </ul>
          </div>

          <label className={styles.wrapLabel}>
            Xác nhận mật khẩu mới
            <div className={styles.inputRow}>
              <input
                className={`${styles.input} ${styles.withAction}`}
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                className={styles.toggle}
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Ẩn xác nhận mật khẩu' : 'Hiện xác nhận mật khẩu'}
              >
                {showConfirmPassword ? 'Ẩn' : 'Hiện'}
              </button>
            </div>
          </label>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className={styles.primary}
            disabled={isSubmitting || !newPassword || !confirmPassword}
          >
            {isSubmitting ? 'Đang đặt lại…' : 'Đặt lại mật khẩu'}
          </button>
        </form>
      </section>
    );
  }

  // Step 2: Verify OTP
  return (
    <section className={styles.page}>
      <h1>Xác thực mã đặt lại mật khẩu</h1>

      {statusMessage && (
        <p className={styles.status} role="status">
          {statusMessage}
        </p>
      )}

      <form className={styles.form} onSubmit={onVerifyOtp}>
        {isEditingEmail ? (
          <label className={styles.wrapLabel}>
            Email
            <div className={styles.splitRow}>
              <input
                className={styles.input}
                type="email"
                value={email}
                onChange={(event) => handleEmailChange(event.target.value)}
                autoComplete="email"
                required
              />
              {email && (
                <button
                  type="button"
                  className={styles.inlineButton}
                  onClick={() => setIsEditingEmail(false)}
                >
                  Xong
                </button>
              )}
            </div>
          </label>
        ) : (
          <div className={styles.emailRow}>
            <span>
              Email: <strong>{email}</strong>
            </span>{' '}
            <button
              type="button"
              className={styles.inlineButton}
              onClick={() => setIsEditingEmail(true)}
            >
              Đổi email
            </button>
          </div>
        )}

        <label className={styles.wrapLabel}>
          Mã đặt lại mật khẩu
          <input
            className={`${styles.input} ${styles.otp}`}
            type="text"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            autoComplete="one-time-code"
            placeholder="000000"
            required
          />
        </label>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className={styles.primary}
          disabled={isSubmitting || isResending || code.length !== 6 || !email}
        >
          {isSubmitting ? 'Đang xác thực…' : 'Xác thực mã'}
        </button>
      </form>

      <div className={styles.resend}>
        <p>Chưa nhận được mã? Kiểm tra mục Quảng cáo và Thư rác, hoặc gửi lại yêu cầu.</p>
        <button
          type="button"
          className={styles.secondary}
          disabled={isResending || isSubmitting || remainingSeconds > 0 || !email}
          onClick={onResend}
        >
          {isResending
            ? 'Đang gửi yêu cầu…'
            : remainingSeconds > 0
              ? `Gửi lại sau ${remainingSeconds}s`
              : 'Gửi lại mã'}
        </button>
      </div>

      <p className={styles.navigation}>
        <Link to="/quen-mat-khau">Quay lại trang quên mật khẩu</Link>
      </p>
    </section>
  );
}
