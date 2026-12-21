import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { apiPost, requestErrorText } from '@/core';

import styles from './Checkout.module.css';
import { rememberGuestOrder } from './guest-orders.js';

interface Grant {
  orderId: string;
  accessToken: string;
  expiresAt: string;
}

/**
 * Tra cuu don mua khong can tai khoan (ADR-236): ma don + email -> OTP 6 so qua email -> ma truy cap
 * 60 phut giu trong sessionStorage. Email trong link cua shop chi dien san ma don (`?don=`).
 */
export function OrderLookupPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const ids = useId();
  const [orderCode, setOrderCode] = useState(params.get('don') ?? '');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const normalized = () => ({
    orderCode: orderCode.trim().toUpperCase(),
    email: email.trim().toLowerCase(),
  });
  const request = useMutation({
    mutationFn: () => apiPost<{ message: string }>('/order-lookup/request', normalized()),
    onSuccess: (result) => setSent(result.message),
  });
  const verify = useMutation({
    mutationFn: () =>
      apiPost<Grant>('/order-lookup/verify', { ...normalized(), code: code.trim() }),
    onSuccess: (grant) => {
      rememberGuestOrder(grant.orderId, grant.accessToken, grant.expiresAt, normalized().email);
      navigate(`/don-hang/${grant.orderId}`);
    },
  });
  const onRequest = (event: FormEvent) => {
    event.preventDefault();
    verify.reset();
    request.mutate();
  };
  const onVerify = (event: FormEvent) => {
    event.preventDefault();
    verify.mutate();
  };

  return (
    <div className={styles.page}>
      <p className={styles.eyebrow}>Đơn hàng</p>
      <h1 className={styles.title}>Tra cứu đơn hàng</h1>
      <p className={styles.lead}>
        Dành cho đơn mua không cần tài khoản. Nhập mã đơn (trong email xác nhận) và email đặt hàng,
        shop gửi mã xác minh 6 số qua email. Đơn đã lưu vào tài khoản thì{' '}
        <Link to="/login" state={{ from: '/tai-khoan/don-hang' }}>
          đăng nhập
        </Link>{' '}
        để xem.
      </p>
      <section className={styles.section}>
        <form onSubmit={onRequest} aria-label="Gửi mã xác minh">
          <label className={styles.promotion} htmlFor={`${ids}-code`}>
            Mã đơn
          </label>
          <input
            id={`${ids}-code`}
            className={styles.promotionInput}
            value={orderCode}
            onChange={(event) => setOrderCode(event.target.value)}
            placeholder="FR261221XXXXXXXX"
            autoComplete="off"
            required
          />
          <label className={styles.promotion} htmlFor={`${ids}-email`}>
            Email đặt hàng
          </label>
          <input
            id={`${ids}-email`}
            className={styles.promotionInput}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <button type="submit" className={styles.cta} disabled={request.isPending}>
            {request.isPending ? 'Đang gửi…' : sent ? 'Gửi lại mã' : 'Gửi mã xác minh'}
          </button>
        </form>
        {request.error && (
          <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
            {requestErrorText(request.error, 'mutation')}
          </p>
        )}
        {sent && (
          <p className={`${styles.notice} ${styles.noticeSuccess}`} role="status">
            {sent} Mã có hiệu lực 10 phút; sau 60 giây mới gửi lại được.
          </p>
        )}
      </section>
      {sent && (
        <section className={styles.section}>
          <form onSubmit={onVerify} aria-label="Nhập mã xác minh">
            <label className={styles.promotion} htmlFor={`${ids}-otp`}>
              Mã xác minh
            </label>
            <input
              id={`${ids}-otp`}
              className={styles.promotionInput}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
            />
            <button type="submit" className={styles.cta} disabled={verify.isPending}>
              {verify.isPending ? 'Đang kiểm tra…' : 'Xem đơn'}
            </button>
          </form>
          {verify.error && (
            <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
              {verify.error.message}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
