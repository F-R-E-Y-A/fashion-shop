import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, type FormEvent, useEffect, useId, useRef, useState } from 'react';

import { ApiError, postExternalForm, sessionQueryKeys } from '@/core';
import {
  adminAccessGeneration,
  AdminForbidden,
  SessionChangedError,
  shouldRetryAdminQuery,
  useAdminForbidden,
  useAuth,
} from '@/features/account';
import { ActionFeedback } from '@/ui';

import {
  type ActiveOccasion,
  getUploadConfig,
  settingsKeys,
  type UploadTicket,
} from '../settings.api.js';
import {
  type AdminShopSettings,
  type HomepageOccasionTileConfig,
  type HomepageProductBlockConfig,
  type HomepageSectionSource,
  type HomepageVisibilityConfig,
  isSafeSettingUrl,
  type UpdateShopSettingsPayload,
} from '../settings.types.js';
import styles from './AdminSettingsPage.module.css';
import type { LibraryPage, LoadLibrary } from './MediaLibraryPicker.js';
import { OccasionTilesEditor, validateOccasionTiles } from './OccasionTilesEditor.js';

interface SettingsFormState {
  shopName: string;
  taxCode: string;
  hotline: string;
  freeShipThreshold: string;
  memberFreeShipThreshold: string;
  lowStockThreshold: string;
  announcementEnabled: boolean;
  announcementText: string;
  announcementLinkUrl: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImageUrl: string;
  heroImageUploadKey: string;
  heroImageAlt: string;
  heroSearchPlaceholder: string;
  heroCtaLabel: string;
  heroCtaUrl: string;
  productBlocks: HomepageProductBlockConfig[];
  visibility: HomepageVisibilityConfig;
  occasionTiles: HomepageOccasionTileConfig[];
}

interface DraftState {
  form: SettingsFormState;
  /** Giu moc updatedAt luc bat dau sua ban nhap de query tai lai nen khong lam mat kiem tra 409. */
  expectedUpdatedAt: string | null;
}

interface FeedbackNotice {
  key: number;
  tone: 'success' | 'error' | 'warning';
  message: string;
  conflict?: boolean;
}

const SOURCE_LABELS: Record<HomepageSectionSource, string> = {
  newest: 'Hàng mới về (mới nhất)',
  featured: 'Sản phẩm nổi bật',
  category: 'Theo đường dẫn danh mục',
  search: 'Theo từ khóa tìm kiếm',
};

const ACCEPTED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Bon khoi bat/tat cua trang chu V2.1 (ADR-218), theo thu tu khoi tren trang. */
const VISIBILITY_LABELS: Record<keyof HomepageVisibilityConfig, string> = {
  showOccasionTiles: 'Ô dịp mặc dưới banner',
  showLooks: 'Khối Phối đồ (bộ phối)',
  showCategoryTiles: 'Ô danh mục',
  showAudienceLinks: 'Liên kết Đồ nữ / Đồ nam trong khối danh mục',
};

interface CreateOptionsOccasions {
  occasions?: ActiveOccasion[];
}

function toFormState(data: AdminShopSettings): SettingsFormState {
  return {
    shopName: data.shopName,
    taxCode: data.taxCode,
    hotline: data.hotline,
    freeShipThreshold: String(Math.round(Number(data.freeShipThreshold) || 0)),
    memberFreeShipThreshold: String(Math.round(Number(data.memberFreeShipThreshold) || 0)),
    lowStockThreshold: String(data.lowStockThreshold),
    announcementEnabled: data.homepage.announcement.enabled,
    announcementText: data.homepage.announcement.text,
    announcementLinkUrl: data.homepage.announcement.linkUrl,
    heroTitle: data.homepage.hero.title,
    heroSubtitle: data.homepage.hero.subtitle,
    heroImageUrl: data.homepage.hero.imageUrl,
    heroImageUploadKey: '',
    heroImageAlt: data.homepage.hero.imageAlt,
    heroSearchPlaceholder: data.homepage.hero.searchPlaceholder,
    heroCtaLabel: data.homepage.hero.ctaLabel,
    heroCtaUrl: data.homepage.hero.ctaUrl,
    productBlocks: data.homepage.productBlocks.map((b) => ({ ...b })),
    // Chi doc bon khoa v2; khoa cu (showCategoryBento, showAudienceDuo...) may chu tu doi khi doc.
    visibility: {
      showOccasionTiles: data.homepage.visibility.showOccasionTiles,
      showLooks: data.homepage.visibility.showLooks,
      showCategoryTiles: data.homepage.visibility.showCategoryTiles,
      showAudienceLinks: data.homepage.visibility.showAudienceLinks,
    },
    occasionTiles: (data.homepage.occasionTiles ?? []).map((tile) => ({ ...tile })),
  };
}

function validateForm(
  form: SettingsFormState,
  activeOccasionCodes: readonly string[] | null,
): string | null {
  if (!form.shopName.trim()) return 'Tên cửa hàng không được để trống.';
  if (!form.freeShipThreshold.trim()) {
    return 'Ngưỡng miễn phí vận chuyển không được để trống.';
  }
  const freeShip = Number(form.freeShipThreshold);
  if (!Number.isFinite(freeShip) || freeShip < 0 || freeShip > 100_000_000) {
    return 'Ngưỡng miễn phí vận chuyển phải từ 0 đến 100.000.000 VNĐ.';
  }
  // ADR-238 quyen loi 1: may chu tu choi nguong thanh vien cao hon nguong chung; bao truoc o day.
  if (!form.memberFreeShipThreshold.trim()) {
    return 'Ngưỡng miễn phí vận chuyển cho thành viên không được để trống.';
  }
  const memberFreeShip = Number(form.memberFreeShipThreshold);
  if (!Number.isFinite(memberFreeShip) || memberFreeShip < 0 || memberFreeShip > 100_000_000) {
    return 'Ngưỡng miễn phí vận chuyển cho thành viên phải từ 0 đến 100.000.000 VNĐ.';
  }
  if (memberFreeShip > freeShip) {
    return 'Ngưỡng cho thành viên không được cao hơn ngưỡng miễn phí vận chuyển chung.';
  }
  if (!form.lowStockThreshold.trim()) {
    return 'Ngưỡng cảnh báo tồn thấp không được để trống.';
  }
  const lowStock = Number(form.lowStockThreshold);
  if (!Number.isInteger(lowStock) || lowStock < 1 || lowStock > 100) {
    return 'Ngưỡng cảnh báo tồn thấp phải là số nguyên từ 1 đến 100.';
  }
  if (!form.heroTitle.trim()) return 'Tiêu đề banner chính không được để trống.';

  const urlsToCheck: Array<[string, string]> = [
    ['Đường dẫn thanh thông báo', form.announcementLinkUrl],
    ['Đường dẫn ảnh banner', form.heroImageUrl],
    ['Đường dẫn nút CTA banner', form.heroCtaUrl],
  ];
  for (const block of form.productBlocks) {
    if (!block.title.trim()) return 'Tiêu đề khối sản phẩm không được để trống.';
    if (block.source === 'search' && block.query.trim().length < 2) {
      return `Từ khóa tìm kiếm ở khối "${block.title}" cần ít nhất 2 ký tự.`;
    }
    if (!Number.isInteger(block.limit) || block.limit < 1 || block.limit > 20) {
      return `Số sản phẩm ở khối "${block.title}" phải từ 1 đến 20.`;
    }
    urlsToCheck.push([`Đường dẫn khối "${block.title}"`, block.linkUrl]);
  }
  for (const [label, url] of urlsToCheck) {
    if (!isSafeSettingUrl(url)) {
      return `${label} không hợp lệ. Chỉ chấp nhận URL bắt đầu bằng / hoặc http(s)://.`;
    }
  }
  return validateOccasionTiles(form.occasionTiles, activeOccasionCodes);
}

export function AdminSettingsPage() {
  const { user, authenticatedRequest, getSessionEpoch } = useAuth();
  const actorId = user?.id ?? 'anonymous';
  const queryClient = useQueryClient();
  const { forbidden, markForbidden, guardQuery } = useAdminForbidden(actorId, getSessionEpoch);

  const [draft, setDraft] = useState<DraftState | null>(null);
  const [notice, setNotice] = useState<FeedbackNotice | null>(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const noticeSeq = useRef(0);
  const noticeRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();

  const pushNotice = (tone: FeedbackNotice['tone'], message: string, conflict = false) => {
    noticeSeq.current += 1;
    setNotice({ key: noticeSeq.current, tone, message, conflict });
  };

  const settingsQuery = useQuery({
    queryKey: settingsKeys.admin(actorId),
    queryFn: ({ signal }) =>
      guardQuery(() => authenticatedRequest<AdminShopSettings>('/admin/settings', { signal })),
    enabled: !forbidden,
    retry: shouldRetryAdminQuery,
  });

  const uploadConfigQuery = useQuery({
    queryKey: settingsKeys.uploadConfig(),
    queryFn: getUploadConfig,
    staleTime: 300_000,
    retry: false,
  });

  // Dip dang bat lay tu create-options cua catalog quan tri: settings khong import products (ADR-218).
  const occasionsQuery = useQuery({
    queryKey: settingsKeys.occasions(actorId),
    queryFn: ({ signal }) =>
      guardQuery(() =>
        authenticatedRequest<CreateOptionsOccasions>('/admin/products/create-options', { signal }),
      ),
    select: (data) => data.occasions ?? [],
    enabled: !forbidden,
    staleTime: 300_000,
    retry: shouldRetryAdminQuery,
  });
  const loadLibrary: LoadLibrary = (folder, cursor, { signal, fresh }) => {
    const params = new URLSearchParams({ folder });
    if (cursor) params.set('cursor', cursor);
    if (fresh) params.set('fresh', '1');
    return authenticatedRequest<LibraryPage>(`/admin/settings/media-library?${params}`, { signal });
  };
  const activeOccasions = occasionsQuery.isError ? undefined : occasionsQuery.data;

  const baseForm = settingsQuery.data ? toFormState(settingsQuery.data) : null;
  const form = draft?.form ?? baseForm;
  const dirty = draft !== null;

  const saveMutation = useMutation({
    mutationFn: async (payload: UpdateShopSettingsPayload) => {
      const epoch = getSessionEpoch();
      const accessGen = adminAccessGeneration(queryClient, actorId);
      const data = await authenticatedRequest<AdminShopSettings>('/admin/settings', {
        method: 'PATCH',
        body: payload,
      });
      return {
        data,
        stale:
          epoch !== getSessionEpoch() || accessGen !== adminAccessGeneration(queryClient, actorId),
      };
    },
    onSuccess: ({ data, stale }) => {
      if (stale) return;
      queryClient.setQueryData(settingsKeys.admin(actorId), data);
      void queryClient.invalidateQueries({ queryKey: settingsKeys.public() });
      void queryClient.invalidateQueries({ queryKey: sessionQueryKeys.adminResource('overview') });
      setDraft(null);
      pushNotice('success', 'Đã lưu cài đặt cửa hàng và cập nhật trang chủ.');
    },
    onError: (error) => {
      if (error instanceof SessionChangedError) return;
      if (error instanceof ApiError && error.body.statusCode === 403) {
        markForbidden();
        return;
      }
      if (error instanceof ApiError && error.body.statusCode === 409) {
        pushNotice(
          'error',
          error.message || 'Cài đặt vừa được cập nhật ở nơi khác. Tải lại để xem bản mới nhất.',
          true,
        );
        return;
      }
      const message =
        error instanceof ApiError && error.message
          ? error.message
          : 'Không lưu được cài đặt cửa hàng. Vui lòng thử lại.';
      pushNotice('error', message);
    },
  });

  useEffect(() => {
    if (notice?.tone !== 'error') return;
    const node = noticeRef.current;
    if (!node || typeof node.scrollIntoView !== 'function') return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  }, [notice]);

  if (forbidden) return <AdminForbidden />;

  const mutateDraft = (updater: (current: SettingsFormState) => SettingsFormState) => {
    setDraft((prev) => {
      if (prev) return { ...prev, form: updater(prev.form) };
      if (!settingsQuery.data) return prev;
      return {
        form: updater(toFormState(settingsQuery.data)),
        expectedUpdatedAt: settingsQuery.data.updatedAt,
      };
    });
  };

  const updateField = <K extends keyof SettingsFormState>(key: K, value: SettingsFormState[K]) => {
    mutateDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateBlock = (index: number, patch: Partial<HomepageProductBlockConfig>) => {
    mutateDraft((prev) => ({
      ...prev,
      productBlocks: prev.productBlocks.map((block, i) =>
        i === index ? { ...block, ...patch } : block,
      ),
    }));
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    mutateDraft((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.productBlocks.length) return prev;
      const next = [...prev.productBlocks];
      const [moved] = next.splice(index, 1);
      if (moved) next.splice(target, 0, moved);
      return { ...prev, productBlocks: next };
    });
  };

  const removeBlock = (index: number) => {
    mutateDraft((prev) => ({
      ...prev,
      productBlocks: prev.productBlocks.filter((_, i) => i !== index),
    }));
  };

  const addBlock = () => {
    mutateDraft((prev) => {
      if (prev.productBlocks.length >= 6) return prev;
      const id = `block-${Date.now().toString(36)}`;
      return {
        ...prev,
        productBlocks: [
          ...prev.productBlocks,
          {
            id,
            eyebrow: 'Bộ sưu tập',
            title: 'Khối sản phẩm mới',
            source: 'category',
            query: 'ao',
            limit: 8,
            linkLabel: 'Xem tất cả',
            linkUrl: '/tim-kiem',
            enabled: true,
          },
        ],
      };
    });
  };

  const handleBannerFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const maxBytes = uploadConfigQuery.data?.maxBytes ?? 5 * 1024 * 1024;
    if (!ACCEPTED_IMAGE_MIME.has(file.type)) {
      pushNotice('error', 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.');
      return;
    }
    if (file.size > maxBytes) {
      pushNotice('error', 'Ảnh banner vượt quá dung lượng tối đa cho phép.');
      return;
    }
    const epoch = getSessionEpoch();
    const accessGen = adminAccessGeneration(queryClient, actorId);
    const isCurrentSession = () =>
      epoch === getSessionEpoch() && accessGen === adminAccessGeneration(queryClient, actorId);

    setUploadingBanner(true);
    try {
      const ticket = await authenticatedRequest<UploadTicket>('/admin/settings/upload-tickets', {
        method: 'POST',
      });
      if (!isCurrentSession()) return;
      const formData = new FormData();
      for (const [k, v] of Object.entries(ticket.fields)) {
        formData.append(k, v);
      }
      formData.append('file', file);
      const uploaded = await postExternalForm<{ secure_url?: string; url?: string }>(
        ticket.uploadUrl,
        formData,
      );
      if (!isCurrentSession()) return;
      const previewUrl = uploaded.secure_url || uploaded.url || '';
      mutateDraft((prev) => ({
        ...prev,
        heroImageUploadKey: ticket.key,
        heroImageUrl: previewUrl || prev.heroImageUrl,
      }));
      pushNotice('success', 'Đã tải ảnh banner lên. Bấm "Lưu cài đặt" để áp dụng ra trang chủ.');
    } catch (error) {
      if (error instanceof SessionChangedError || !isCurrentSession()) return;
      if (error instanceof ApiError && error.body.statusCode === 403) {
        markForbidden();
        return;
      }
      pushNotice(
        'error',
        error instanceof ApiError && error.message
          ? error.message
          : 'Không tải được ảnh banner lên kho lưu trữ.',
      );
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleReset = () => {
    setDraft(null);
    setNotice(null);
  };

  const handleReloadLatest = async () => {
    setDraft(null);
    setNotice(null);
    await settingsQuery.refetch();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const validationError = validateForm(
      form,
      activeOccasions ? activeOccasions.map((occasion) => occasion.code) : null,
    );
    if (validationError) {
      pushNotice('error', validationError);
      return;
    }

    const expectedUpdatedAt = draft
      ? draft.expectedUpdatedAt
      : (settingsQuery.data?.updatedAt ?? null);
    const payload: UpdateShopSettingsPayload = {
      shopName: form.shopName.trim(),
      taxCode: form.taxCode.trim(),
      hotline: form.hotline.trim(),
      freeShipThreshold: Number(form.freeShipThreshold),
      memberFreeShipThreshold: Number(form.memberFreeShipThreshold),
      lowStockThreshold: Number(form.lowStockThreshold),
      ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
      homepage: {
        announcement: {
          enabled: form.announcementEnabled,
          text: form.announcementText.trim(),
          linkUrl: form.announcementLinkUrl.trim(),
        },
        hero: {
          title: form.heroTitle.trim(),
          subtitle: form.heroSubtitle.trim(),
          imageUrl: form.heroImageUrl.trim(),
          ...(form.heroImageUploadKey ? { imageUploadKey: form.heroImageUploadKey } : {}),
          imageAlt: form.heroImageAlt.trim(),
          searchPlaceholder: form.heroSearchPlaceholder.trim(),
          ctaLabel: form.heroCtaLabel.trim(),
          ctaUrl: form.heroCtaUrl.trim(),
        },
        productBlocks: form.productBlocks.map((block) => ({
          ...block,
          eyebrow: block.eyebrow.trim(),
          title: block.title.trim(),
          query: block.query.trim(),
          linkLabel: block.linkLabel.trim(),
          linkUrl: block.linkUrl.trim(),
        })),
        visibility: { ...form.visibility },
        occasionTiles: form.occasionTiles.map((tile) => ({
          id: tile.id,
          occasionCode: tile.occasionCode,
          label: tile.label.trim(),
          imageUrl: tile.imageUrl.trim(),
        })),
      },
    };
    saveMutation.mutate(payload);
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Hệ thống</p>
        <div className={styles.headingRow}>
          <h1 className={styles.title}>Cài đặt cửa hàng</h1>
        </div>
        <p className={styles.subtitle}>
          Thiết lập thông tin cửa hàng, giao hàng, tồn kho và bố cục trang chủ.
        </p>
        {form && (
          <nav className={styles.sectionNav} aria-label="Mục cài đặt">
            <a className={styles.sectionAnchor} href="#settings-shop-heading">
              Cửa hàng
            </a>
            <a className={styles.sectionAnchor} href="#settings-banner-heading">
              Banner
            </a>
            <a className={styles.sectionAnchor} href="#settings-occasion-heading">
              Ô dịp mặc
            </a>
            <a className={styles.sectionAnchor} href="#settings-blocks-heading">
              Khối sản phẩm
            </a>
          </nav>
        )}
      </header>

      {notice && (
        <div ref={noticeRef}>
          <ActionFeedback
            noticeKey={notice.key}
            sessionScope={`${actorId}:${getSessionEpoch()}`}
            tone={notice.tone}
            message={notice.message}
            onDismiss={() => setNotice(null)}
            action={
              notice.conflict
                ? {
                    label: 'Tải lại bản mới nhất',
                    onClick: () => void handleReloadLatest(),
                    disabled: settingsQuery.isRefetching,
                  }
                : undefined
            }
          />
        </div>
      )}

      {settingsQuery.isLoading && (
        <div className={styles.stateBox} role="status">
          Đang tải cài đặt cửa hàng…
        </div>
      )}

      {settingsQuery.isError && !form && (
        <div className={`${styles.stateBox} ${styles.errorBox}`} role="alert">
          <span>Không tải được cài đặt cửa hàng.</span>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => void settingsQuery.refetch()}
            disabled={settingsQuery.isRefetching}
          >
            Thử lại
          </button>
        </div>
      )}

      {form && (
        <form id="admin-settings-form" className={styles.form} onSubmit={handleSubmit} noValidate>
          <section className={styles.panel} aria-labelledby="settings-shop-heading">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="settings-shop-heading" className={styles.panelTitle}>
                  Thông tin cửa hàng & ngưỡng vận hành
                </h2>
                <p className={styles.panelText}>
                  Tên shop, mã số thuế và hotline hiển thị ở chân trang và trang chính sách. Ngưỡng
                  freeship áp dụng ngay cho báo giá giao hàng.
                </p>
              </div>
            </div>

            <div className={styles.gridTwo}>
              <label className={styles.field}>
                <span>Tên cửa hàng</span>
                <input
                  type="text"
                  maxLength={120}
                  value={form.shopName}
                  onChange={(e) => updateField('shopName', e.target.value)}
                  required
                />
              </label>

              <label className={styles.field}>
                <span>Mã số thuế</span>
                <input
                  type="text"
                  maxLength={32}
                  placeholder="Ví dụ: 0312345678"
                  value={form.taxCode}
                  onChange={(e) => updateField('taxCode', e.target.value)}
                />
              </label>

              <label className={styles.field}>
                <span>Hotline</span>
                <input
                  type="text"
                  maxLength={32}
                  placeholder="Ví dụ: 1900 6868"
                  value={form.hotline}
                  onChange={(e) => updateField('hotline', e.target.value)}
                />
              </label>

              <label className={styles.field}>
                <span>Ngưỡng miễn phí vận chuyển (VNĐ)</span>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  step={1000}
                  value={form.freeShipThreshold}
                  onChange={(e) => updateField('freeShipThreshold', e.target.value)}
                />
                <span className={styles.hint}>
                  Áp dụng trên tiền hàng sau giảm giá. Đặt 0 để miễn phí vận chuyển mọi đơn.
                </span>
              </label>

              <label className={styles.field}>
                <span>Ngưỡng miễn phí vận chuyển cho thành viên (VNĐ)</span>
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  step={1000}
                  value={form.memberFreeShipThreshold}
                  onChange={(e) => updateField('memberFreeShipThreshold', e.target.value)}
                />
                <span className={styles.hint}>
                  Áp cho đơn đặt khi đăng nhập; không cao hơn ngưỡng chung. Giỏ hàng của khách hiện
                  lời mời đăng nhập theo mức này.
                </span>
              </label>

              <label className={styles.field}>
                <span>Ngưỡng cảnh báo tồn thấp</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={form.lowStockThreshold}
                  onChange={(e) => updateField('lowStockThreshold', e.target.value)}
                />
                <span className={styles.hint}>
                  Biến thể có số khả dụng từ 0 đến ngưỡng này sẽ hiện ở bảng Tồn thấp và gửi cảnh
                  báo tự động.
                </span>
              </label>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="settings-banner-heading">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="settings-banner-heading" className={styles.panelTitle}>
                  Trang chủ — Banner & thanh thông báo
                </h2>
                <p className={styles.panelText}>
                  Thay đổi tiêu đề, ảnh nền banner chính và dải thông báo chiến dịch trên trang chủ.
                </p>
              </div>
            </div>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={form.announcementEnabled}
                onChange={(e) => updateField('announcementEnabled', e.target.checked)}
              />
              <span>Hiển thị thanh thông báo đầu trang chủ</span>
            </label>

            {form.announcementEnabled && (
              <div className={styles.gridTwo}>
                <label className={styles.field}>
                  <span>Nội dung thanh thông báo</span>
                  <input
                    type="text"
                    maxLength={200}
                    placeholder="Ví dụ: Freeship đơn từ 300.000đ cho bộ sưu tập mới"
                    value={form.announcementText}
                    onChange={(e) => updateField('announcementText', e.target.value)}
                  />
                </label>

                <label className={styles.field}>
                  <span>Đường dẫn thanh thông báo (tùy chọn)</span>
                  <input
                    type="text"
                    maxLength={500}
                    placeholder="/tim-kiem hoặc https://..."
                    value={form.announcementLinkUrl}
                    onChange={(e) => updateField('announcementLinkUrl', e.target.value)}
                  />
                </label>
              </div>
            )}

            <div className={styles.gridTwo}>
              <label className={styles.fieldFull}>
                <span>Tiêu đề banner chính</span>
                <input
                  type="text"
                  maxLength={160}
                  value={form.heroTitle}
                  onChange={(e) => updateField('heroTitle', e.target.value)}
                  required
                />
              </label>

              <label className={styles.fieldFull}>
                <span>Mô tả banner chính</span>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={form.heroSubtitle}
                  onChange={(e) => updateField('heroSubtitle', e.target.value)}
                />
              </label>

              <label className={styles.field}>
                <span>Đường dẫn ảnh banner (tùy chọn)</span>
                <input
                  type="text"
                  maxLength={500}
                  placeholder="https://… hoặc /images/…"
                  value={form.heroImageUrl}
                  onChange={(e) => {
                    updateField('heroImageUrl', e.target.value);
                    updateField('heroImageUploadKey', '');
                  }}
                />
              </label>

              <label className={styles.field}>
                <span>Văn bản thay thế ảnh (alt)</span>
                <input
                  type="text"
                  maxLength={160}
                  value={form.heroImageAlt}
                  onChange={(e) => updateField('heroImageAlt', e.target.value)}
                />
              </label>

              <div className={styles.fieldFull}>
                <div className={styles.heroPreviewRow}>
                  {isSafeSettingUrl(form.heroImageUrl) && form.heroImageUrl.trim() && (
                    <img
                      className={styles.heroThumb}
                      src={form.heroImageUrl.trim()}
                      alt={form.heroImageAlt || 'Xem trước banner'}
                    />
                  )}
                  <div className={styles.uploadRow}>
                    {uploadConfigQuery.data?.enabled && (
                      <>
                        <input
                          id={fileInputId}
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className={styles.fileInput}
                          onChange={(e) => void handleBannerFileChange(e)}
                        />
                        <button
                          type="button"
                          className={styles.secondary}
                          disabled={uploadingBanner || saveMutation.isPending}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          {uploadingBanner ? 'Đang tải ảnh…' : 'Tải ảnh banner mới'}
                        </button>
                      </>
                    )}
                    {form.heroImageUrl.trim() && (
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={uploadingBanner || saveMutation.isPending}
                        onClick={() =>
                          mutateDraft((prev) => ({
                            ...prev,
                            heroImageUrl: '',
                            heroImageUploadKey: '',
                          }))
                        }
                      >
                        Bỏ ảnh banner
                      </button>
                    )}
                    <span className={styles.hint}>
                      Để trống ảnh để dùng khối chữ và biểu tượng F.R.E.Y.A. Có ảnh thì dùng đường
                      dẫn nội bộ (bắt đầu bằng <code>/</code>) hoặc ảnh <code>https://</code>.
                    </span>
                  </div>
                </div>
              </div>

              <label className={styles.field}>
                <span>Gợi ý ô tìm kiếm trên banner</span>
                <input
                  type="text"
                  maxLength={120}
                  value={form.heroSearchPlaceholder}
                  onChange={(e) => updateField('heroSearchPlaceholder', e.target.value)}
                />
              </label>

              <label className={styles.field}>
                <span>Nhãn nút CTA banner (tùy chọn)</span>
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Ví dụ: Khám phá bộ sưu tập"
                  value={form.heroCtaLabel}
                  onChange={(e) => updateField('heroCtaLabel', e.target.value)}
                />
              </label>

              <label className={styles.fieldFull}>
                <span>Đường dẫn nút CTA banner</span>
                <input
                  type="text"
                  maxLength={500}
                  placeholder="/danh-muc/ao hoặc /tim-kiem"
                  value={form.heroCtaUrl}
                  onChange={(e) => updateField('heroCtaUrl', e.target.value)}
                />
              </label>
            </div>
          </section>

          <OccasionTilesEditor
            tiles={form.occasionTiles}
            occasions={activeOccasions}
            occasionsFailed={occasionsQuery.isError}
            disabled={saveMutation.isPending}
            onChange={(tiles) => updateField('occasionTiles', tiles)}
            loadLibrary={uploadConfigQuery.data?.enabled ? loadLibrary : undefined}
            libraryKey={settingsKeys.admin(actorId)}
          />

          <section className={styles.panel} aria-labelledby="settings-blocks-heading">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="settings-blocks-heading" className={styles.panelTitle}>
                  Trang chủ — Khối sản phẩm & bố cục
                </h2>
                <p className={styles.panelText}>
                  Bật/tắt các khối của trang chủ và sắp xếp tối đa 6 khối sản phẩm. Khối sản phẩm
                  đầu tiên đứng ngay sau ô dịp mặc.
                </p>
              </div>
              <button
                type="button"
                className={styles.secondary}
                onClick={addBlock}
                disabled={form.productBlocks.length >= 6}
              >
                + Thêm khối sản phẩm
              </button>
            </div>

            <div
              className={styles.toggleGrid}
              role="group"
              aria-label="Khối hiển thị trên trang chủ"
            >
              {(Object.keys(VISIBILITY_LABELS) as (keyof HomepageVisibilityConfig)[]).map((key) => (
                <label key={key} className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={form.visibility[key]}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      mutateDraft((prev) => ({
                        ...prev,
                        visibility: { ...prev.visibility, [key]: checked },
                      }));
                    }}
                  />
                  <span>{VISIBILITY_LABELS[key]}</span>
                </label>
              ))}
            </div>

            <div className={styles.blockList}>
              {form.productBlocks.map((block, index) => (
                <div key={block.id} className={styles.blockCard}>
                  <div className={styles.blockHeader}>
                    <div className={styles.blockTitleGroup}>
                      <span className={styles.blockBadge}>Khối #{index + 1}</span>
                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={block.enabled}
                          onChange={(e) => updateBlock(index, { enabled: e.target.checked })}
                        />
                        <span>Hiển thị trên trang chủ</span>
                      </label>
                    </div>
                    <div className={styles.blockControls}>
                      <button
                        type="button"
                        className={styles.smallButton}
                        disabled={index === 0}
                        onClick={() => moveBlock(index, -1)}
                        aria-label={`Đưa khối ${block.title} lên trên`}
                      >
                        ↑ Lên
                      </button>
                      <button
                        type="button"
                        className={styles.smallButton}
                        disabled={index === form.productBlocks.length - 1}
                        onClick={() => moveBlock(index, 1)}
                        aria-label={`Đưa khối ${block.title} xuống dưới`}
                      >
                        ↓ Xuống
                      </button>
                      <button
                        type="button"
                        className={styles.dangerSmallButton}
                        onClick={() => removeBlock(index)}
                        aria-label={`Xóa khối ${block.title}`}
                      >
                        Xóa
                      </button>
                    </div>
                  </div>

                  <div className={styles.gridTwo}>
                    <label className={styles.field}>
                      <span>Nhãn phụ phía trên</span>
                      <input
                        type="text"
                        maxLength={60}
                        value={block.eyebrow}
                        onChange={(e) => updateBlock(index, { eyebrow: e.target.value })}
                      />
                    </label>

                    <label className={styles.field}>
                      <span>Tiêu đề khối sản phẩm</span>
                      <input
                        type="text"
                        maxLength={120}
                        value={block.title}
                        onChange={(e) => updateBlock(index, { title: e.target.value })}
                        required
                      />
                    </label>

                    <label className={styles.field}>
                      <span>Nguồn sản phẩm</span>
                      <select
                        value={block.source}
                        onChange={(e) =>
                          updateBlock(index, { source: e.target.value as HomepageSectionSource })
                        }
                      >
                        {(Object.keys(SOURCE_LABELS) as HomepageSectionSource[]).map((src) => (
                          <option key={src} value={src}>
                            {SOURCE_LABELS[src]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={styles.field}>
                      <span>Số lượng sản phẩm (1–20)</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={block.limit}
                        onChange={(e) =>
                          updateBlock(index, {
                            limit: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                          })
                        }
                      />
                    </label>

                    {(block.source === 'category' || block.source === 'search') && (
                      <label className={styles.fieldFull}>
                        <span>
                          {block.source === 'category'
                            ? 'Đường dẫn danh mục (ví dụ: ao, quan, phu-kien)'
                            : 'Từ khóa tìm kiếm (tối thiểu 2 ký tự, ví dụ: polo, linen)'}
                        </span>
                        <input
                          type="text"
                          maxLength={120}
                          value={block.query}
                          onChange={(e) => updateBlock(index, { query: e.target.value })}
                        />
                      </label>
                    )}

                    <label className={styles.field}>
                      <span>Nhãn liên kết xem thêm</span>
                      <input
                        type="text"
                        maxLength={60}
                        value={block.linkLabel}
                        onChange={(e) => updateBlock(index, { linkLabel: e.target.value })}
                      />
                    </label>

                    <label className={styles.field}>
                      <span>Đường dẫn xem thêm</span>
                      <input
                        type="text"
                        maxLength={500}
                        value={block.linkUrl}
                        onChange={(e) => updateBlock(index, { linkUrl: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </section>
          {dirty && (
            <div className={styles.stickySaveBar} role="region" aria-label="Thay đổi chưa lưu">
              <span className={styles.stickySaveText}>Có thay đổi chưa lưu</span>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={handleReset}
                  disabled={saveMutation.isPending}
                >
                  Hoàn tác
                </button>
                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={saveMutation.isPending || uploadingBanner}
                >
                  {saveMutation.isPending ? 'Đang lưu…' : 'Lưu cài đặt'}
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
