import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ApiError, pageTitle } from '@/core';
import {
  COOKIE_CONSENT_EVENT,
  type CookieConsentRecord,
  openCookiePreferences,
  readCookieConsent,
} from '@/features/policy';

import { hasAdminRole } from '../admin/user-labels.js';
import { deleteMyAccount, exportMyData } from '../api/privacy.api.js';
import { useAuth } from '../AuthProvider.js';
import { SessionChangedError } from '../session-sync.js';
import styles from './AccountPages.module.css';

function deleteAccountErrorMessage(error: unknown): string {
  if (error instanceof SessionChangedError) return error.message;
  if (error instanceof ApiError) {
    switch (error.body.code) {
      case 'CURRENT_PASSWORD_INVALID':
        return 'Mật khẩu hiện tại không đúng.';
      case 'ACTIVE_ORDERS_EXIST':
        return 'Bạn đang có đơn hàng chưa hoàn tất nên chưa thể xóa tài khoản. Vui lòng chờ đơn hoàn tất hoặc hủy đơn trước.';
      case 'ACTIVE_RETURNS_EXIST':
        return 'Bạn đang có yêu cầu trả hàng chưa hoàn tất nên chưa thể xóa tài khoản.';
      case 'CANNOT_DELETE_ADMIN':
        return 'Không thể tự xóa tài khoản quản trị viên.';
      default:
        return error.message || 'Không thể xóa tài khoản lúc này. Vui lòng thử lại.';
    }
  }
  return 'Không thể xóa tài khoản lúc này. Vui lòng kiểm tra kết nối và thử lại.';
}

export function PrivacyPage() {
  const { user, authenticatedRequest, logout } = useAuth();
  const navigate = useNavigate();
  const isAdmin = hasAdminRole(user);

  const [cookieConsent, setCookieConsent] = useState<CookieConsentRecord | null>(() =>
    readCookieConsent(),
  );
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    document.title = pageTitle('Quyền riêng tư & dữ liệu');
  }, []);

  useEffect(() => {
    const onChanged = () => setCookieConsent(readCookieConsent());
    window.addEventListener(COOKIE_CONSENT_EVENT, onChanged);
    return () => window.removeEventListener(COOKIE_CONSENT_EVENT, onChanged);
  }, []);

  async function handleExport() {
    setExportError(null);
    setExportSuccess(null);
    setExporting(true);
    try {
      const payload = await exportMyData(authenticatedRequest);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `freya-du-lieu-ca-nhan-${dateStamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExportSuccess('Đã tải tệp JSON dữ liệu cá nhân của bạn.');
    } catch (error) {
      if (error instanceof SessionChangedError) {
        setExportError(error.message);
      } else {
        setExportError('Không thể tải dữ liệu cá nhân lúc này. Vui lòng thử lại.');
      }
    } finally {
      setExporting(false);
    }
  }

  async function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleteError(null);
    if (!password) {
      setDeleteError('Vui lòng nhập mật khẩu hiện tại để xác nhận.');
      return;
    }
    if (!confirmed) {
      setDeleteError('Vui lòng đánh dấu xác nhận bạn đã hiểu hậu quả của việc xóa tài khoản.');
      return;
    }
    setDeleting(true);
    try {
      await deleteMyAccount(authenticatedRequest, password);
      await logout();
      navigate('/login', {
        replace: true,
        state: {
          notice: 'Tài khoản của bạn đã được xóa vĩnh viễn và các đơn hàng cũ đã được ẩn danh hóa.',
        },
      });
    } catch (error) {
      setDeleteError(deleteAccountErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  const cookieSummary =
    cookieConsent === null
      ? 'Chưa chọn (đang chỉ dùng cookie thiết yếu)'
      : cookieConsent.analytics
        ? 'Đã đồng ý cookie thiết yếu và cookie phân tích'
        : 'Chỉ dùng cookie thiết yếu (tắt analytics)';

  return (
    <div className={styles.stack}>
      <section className={styles.flat} aria-labelledby="privacy-export-heading">
        <h2 id="privacy-export-heading">Xuất dữ liệu cá nhân</h2>
        <p className={styles.hint}>
          Tải xuống bản sao JSON gồm thông tin hồ sơ, sổ địa chỉ, lịch sử đơn hàng, đánh giá, yêu
          cầu trả hàng và tùy chọn thông báo gắn với tài khoản của bạn.
        </p>
        {exportError && (
          <p className={styles.error} role="alert">
            {exportError}
          </p>
        )}
        {exportSuccess && (
          <p className={styles.success} role="status">
            {exportSuccess}
          </p>
        )}
        <button
          type="button"
          className={styles.secondary}
          disabled={exporting}
          onClick={() => void handleExport()}
        >
          {exporting ? 'Đang chuẩn bị tệp JSON…' : 'Tải dữ liệu của tôi (JSON)'}
        </button>
      </section>

      <section className={styles.flat} aria-labelledby="privacy-cookie-heading">
        <h2 id="privacy-cookie-heading">Tùy chọn cookie</h2>
        <p className={styles.hint}>
          Trạng thái hiện tại: <strong>{cookieSummary}</strong>. Xem chi tiết tại{' '}
          <Link to="/chinh-sach/bao-mat">Chính sách bảo mật &amp; cookie</Link>.
        </p>
        <button type="button" className={styles.secondary} onClick={openCookiePreferences}>
          Chỉnh sửa tùy chọn cookie
        </button>
      </section>

      <section className={styles.flat} aria-labelledby="privacy-delete-heading">
        <h2 id="privacy-delete-heading">Xóa tài khoản vĩnh viễn</h2>
        <p className={styles.hint}>
          Hành động này không thể hoàn tác. Hồ sơ cá nhân, sổ địa chỉ, giỏ hàng và phiên đăng nhập
          sẽ bị xóa ngay lập tức. Các đơn hàng đã hoàn tất trước đó sẽ <strong>không bị xóa</strong>{' '}
          mà được <strong>ẩn danh hóa</strong> (gỡ liên kết tài khoản và xóa email, tên, số điện
          thoại, địa chỉ chi tiết) theo nghĩa vụ kế toán.
        </p>

        {isAdmin ? (
          <p className={styles.note} role="note">
            Tài khoản quản trị viên không thể tự xóa trực tiếp tại đây để bảo toàn quyền vận hành
            cửa hàng.
          </p>
        ) : (
          <form className={styles.form} onSubmit={(e) => void handleDelete(e)} noValidate>
            <label className={styles.label} htmlFor="delete-account-password">
              Mật khẩu hiện tại
              <input
                className={styles.input}
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={password}
                disabled={deleting}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            <label className={styles.checkbox}>
              <input
                type="checkbox"
                checked={confirmed}
                disabled={deleting}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>
                Tôi hiểu tài khoản sẽ bị xóa vĩnh viễn và các đơn hàng cũ sẽ được ẩn danh hóa.
              </span>
            </label>

            {deleteError && (
              <p className={styles.error} role="alert">
                {deleteError}
              </p>
            )}

            <div>
              <button type="submit" className={styles.danger} disabled={deleting}>
                {deleting ? 'Đang xóa tài khoản…' : 'Xóa tài khoản vĩnh viễn'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
