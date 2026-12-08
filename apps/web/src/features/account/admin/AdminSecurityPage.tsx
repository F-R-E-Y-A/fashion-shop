import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

import { ApiError, sessionQueryKeys } from '@/core';
import { ErrorNote, Loading } from '@/ui';

import { useAuth } from '../AuthProvider.js';
import type { TwoFactorEnableResult, TwoFactorSetup, TwoFactorStatus } from '../types.js';
import { shouldRetryAdminQuery } from './admin-errors.js';
import { formatAdminDateTime, useAdminForbidden } from './admin-hooks.js';
import { AdminForbidden } from './AdminForbidden.js';
import styles from './AdminSecurity.module.css';

const securityKeys = {
  status: (actorId: string) => [...sessionQueryKeys.adminResource('2fa'), actorId] as const,
};

export function AdminSecurityPage() {
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actorId = user?.id ?? '';
  const { forbidden, guardQuery } = useAdminForbidden(actorId, getSessionEpoch);
  const queryClient = useQueryClient();

  const [setupData, setSetupData] = useState<TwoFactorSetup | null>(null);
  const [enableCode, setEnableCode] = useState('');
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);
  const [regenPassword, setRegenPassword] = useState('');
  const [regenCode, setRegenCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const statusQuery = useQuery({
    queryKey: securityKeys.status(actorId),
    queryFn: ({ signal }) =>
      guardQuery(() => request<TwoFactorStatus>('/auth/2fa/status', { signal })),
    enabled: Boolean(actorId) && !forbidden,
    retry: shouldRetryAdminQuery,
  });

  const setupMutation = useMutation({
    mutationFn: () => request<TwoFactorSetup>('/auth/2fa/setup', { method: 'POST' }),
    onSuccess: (data) => {
      setSetupData(data);
      setEnableCode('');
      setNotice(null);
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể khởi tạo khóa 2FA.',
      });
    },
  });

  const enableMutation = useMutation({
    mutationFn: () =>
      request<TwoFactorEnableResult>('/auth/2fa/enable', {
        method: 'POST',
        body: { setupToken: setupData?.setupToken, code: enableCode.trim() },
      }),
    onSuccess: (res) => {
      setSetupData(null);
      setEnableCode('');
      setFreshRecoveryCodes(res.recoveryCodes);
      setNotice({
        tone: 'ok',
        text: 'Đã bật xác thực 2 bước (2FA). Hãy lưu ngay 8 mã khôi phục bên dưới ở nơi an toàn!',
      });
      void queryClient.invalidateQueries({ queryKey: securityKeys.status(actorId) });
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Mã TOTP không hợp lệ.',
      });
    },
  });

  const regenMutation = useMutation({
    mutationFn: () =>
      request<{ recoveryCodes: string[] }>('/auth/2fa/recovery-codes/regenerate', {
        method: 'POST',
        body: { password: regenPassword, code: regenCode.trim() },
      }),
    onSuccess: (res) => {
      setRegenPassword('');
      setRegenCode('');
      setFreshRecoveryCodes(res.recoveryCodes);
      setNotice({
        tone: 'ok',
        text: 'Đã tạo 8 mã khôi phục mới (các mã cũ đã bị hủy).',
      });
      void queryClient.invalidateQueries({ queryKey: securityKeys.status(actorId) });
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể tạo lại mã khôi phục.',
      });
    },
  });

  const disableMutation = useMutation({
    mutationFn: () =>
      request<{ enabled: false }>('/auth/2fa/disable', {
        method: 'POST',
        body: { password: disablePassword, code: disableCode.trim() },
      }),
    onSuccess: () => {
      setDisablePassword('');
      setDisableCode('');
      setFreshRecoveryCodes(null);
      setNotice({ tone: 'ok', text: 'Đã tắt xác thực 2 bước (2FA) cho tài khoản quản trị.' });
      void queryClient.invalidateQueries({ queryKey: securityKeys.status(actorId) });
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Mật khẩu hoặc mã 2FA không đúng.',
      });
    },
  });

  if (forbidden) return <AdminForbidden />;

  const status = statusQuery.data;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ tone: 'ok', text: `Đã sao chép ${label}.` });
    } catch {
      setNotice({ tone: 'error', text: 'Trình duyệt chặn thao tác sao chép tự động.' });
    }
  };

  const downloadRecoveryCodes = (codes: string[]) => {
    const blob = new Blob([`F.R.E.Y.A. Admin 2FA Recovery Codes\n\n${codes.join('\n')}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'freya-admin-2fa-recovery-codes.txt';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  const onEnableSubmit = (e: FormEvent) => {
    e.preventDefault();
    enableMutation.mutate();
  };

  const onRegenSubmit = (e: FormEvent) => {
    e.preventDefault();
    regenMutation.mutate();
  };

  const onDisableSubmit = (e: FormEvent) => {
    e.preventDefault();
    disableMutation.mutate();
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Bảo mật tài khoản quản trị</p>
        <h1 className={styles.title}>Xác thực 2 bước (2FA TOTP)</h1>
        <p className={styles.intro}>
          Bảo vệ tài khoản ADMIN bằng ứng dụng Google Authenticator / Authy / 1Password và bộ 8 mã
          khôi phục dự phòng khi mất thiết bị.
        </p>
      </header>

      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={styles.notice}
          data-tone={notice.tone}
        >
          {notice.text}
        </p>
      )}

      {statusQuery.isPending && <Loading label="Đang kiểm tra trạng thái 2FA…" />}
      {statusQuery.isError && (
        <ErrorNote
          label="Không thể tải trạng thái bảo mật 2FA."
          onRetry={() => void statusQuery.refetch()}
        />
      )}

      {status && (
        <section className={styles.panel} aria-labelledby="twofa-status-heading">
          <h2 id="twofa-status-heading" className={styles.panelTitle}>
            Trạng thái hiện tại
          </h2>
          <span className={styles.statusBadge} data-enabled={status.enabled ? 'true' : 'false'}>
            {status.enabled ? 'Đang bật 2FA' : 'Chưa bật 2FA'}
          </span>
          {status.enabled && (
            <p className={styles.intro}>
              Bật lúc: {status.enabledAt ? formatAdminDateTime(status.enabledAt) : '—'} · Còn lại{' '}
              <strong>{status.remainingRecoveryCodes}</strong> mã khôi phục chưa sử dụng.
            </p>
          )}
          {!status.enabled && !setupData && (
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={setupMutation.isPending}
                onClick={() => setupMutation.mutate()}
              >
                {setupMutation.isPending ? 'Đang tạo khóa…' : 'Thiết lập 2FA (TOTP)'}
              </button>
            </div>
          )}
        </section>
      )}

      {setupData && (
        <section className={styles.panel} aria-labelledby="twofa-setup-heading">
          <h2 id="twofa-setup-heading" className={styles.panelTitle}>
            Bước 1: Thêm khóa vào ứng dụng Authenticator
          </h2>
          <p className={styles.intro}>
            Nhập khóa bí mật dưới đây (hoặc dán chuỗi <code>otpauth://</code>) vào ứng dụng Google
            Authenticator, Authy hoặc trình quản lý mật khẩu của bạn.
          </p>
          <div className={styles.codeBox}>{setupData.secret}</div>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => void copyText(setupData.secret, 'khóa bí mật Base32')}
            >
              Sao chép khóa bí mật
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => void copyText(setupData.otpauthUri, 'đường dẫn otpauth://')}
            >
              Sao chép otpauth URI
            </button>
          </div>
          <form className={styles.form} onSubmit={onEnableSubmit}>
            <label className={styles.field}>
              <span>Bước 2: Nhập mã 6 chữ số hiển thị trên ứng dụng để kích hoạt</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={enableCode}
                onChange={(e) => setEnableCode(e.target.value)}
                placeholder="123456"
                required
              />
            </label>
            <div className={styles.actions}>
              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={enableMutation.isPending}
              >
                {enableMutation.isPending ? 'Đang xác nhận…' : 'Kích hoạt 2FA'}
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setSetupData(null)}
              >
                Hủy
              </button>
            </div>
          </form>
        </section>
      )}

      {freshRecoveryCodes && (
        <section className={styles.panel} aria-labelledby="recovery-codes-heading">
          <h2 id="recovery-codes-heading" className={styles.panelTitle}>
            Bộ mã khôi phục dự phòng (chỉ hiển thị 1 lần)
          </h2>
          <p className={styles.intro}>
            Mỗi mã chỉ dùng được một lần khi bạn mất điện thoại. Hãy lưu giữ ở nơi an toàn ngay bây
            giờ.
          </p>
          <ul className={styles.recoveryGrid}>
            {freshRecoveryCodes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => void copyText(freshRecoveryCodes.join('\n'), '8 mã khôi phục')}
            >
              Sao chép bộ mã
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => downloadRecoveryCodes(freshRecoveryCodes)}
            >
              Tải xuống (.txt)
            </button>
          </div>
        </section>
      )}

      {status?.enabled && (
        <>
          <section className={styles.panel} aria-labelledby="regen-heading">
            <h2 id="regen-heading" className={styles.panelTitle}>
              Tạo lại bộ mã khôi phục
            </h2>
            <p className={styles.intro}>
              Tạo 8 mã khôi phục mới và vô hiệu hóa toàn bộ mã cũ chưa dùng.
            </p>
            <form className={styles.form} onSubmit={onRegenSubmit}>
              <label className={styles.field}>
                <span>Mật khẩu hiện tại</span>
                <input
                  type="password"
                  value={regenPassword}
                  onChange={(e) => setRegenPassword(e.target.value)}
                  required
                />
              </label>
              <label className={styles.field}>
                <span>Mã TOTP 6 chữ số hiện tại</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={regenCode}
                  onChange={(e) => setRegenCode(e.target.value)}
                  placeholder="123456"
                  required
                />
              </label>
              <div className={styles.actions}>
                <button
                  type="submit"
                  className={styles.secondaryBtn}
                  disabled={regenMutation.isPending}
                >
                  {regenMutation.isPending ? 'Đang tạo…' : 'Tạo lại mã khôi phục'}
                </button>
              </div>
            </form>
          </section>

          <section className={styles.panel} aria-labelledby="disable-heading">
            <h2 id="disable-heading" className={styles.panelTitle}>
              Tắt xác thực 2 bước (2FA)
            </h2>
            <form className={styles.form} onSubmit={onDisableSubmit}>
              <label className={styles.field}>
                <span>Mật khẩu hiện tại</span>
                <input
                  type="password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  required
                />
              </label>
              <label className={styles.field}>
                <span>Mã TOTP 6 chữ số hoặc mã khôi phục</span>
                <input
                  type="text"
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  placeholder="123456 hoặc XXXX-XXXX"
                  required
                />
              </label>
              <div className={styles.actions}>
                <button
                  type="submit"
                  className={styles.dangerBtn}
                  disabled={disableMutation.isPending}
                >
                  {disableMutation.isPending ? 'Đang tắt 2FA…' : 'Tắt 2FA'}
                </button>
              </div>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
