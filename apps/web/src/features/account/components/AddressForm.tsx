import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';

import { ApiError } from '@/core';
import { Combobox, type ComboboxOption, ErrorNote, Loading } from '@/ui';

import {
  type Address,
  areaKeys,
  type CreateAddressInput,
  listAdministrativeAreas,
} from '../api/profile-address.api.js';
import styles from '../pages/AccountPages.module.css';
import {
  ADDRESS_RULE_TEXT,
  type AddressField,
  addressRejectionField,
  detailAddressError,
  phoneError,
  recipientNameError,
} from './address-rules.js';

/** Go "phu nhuan" hay "p. phu nhuan" deu ra "Phường Phú Nhuận". Chuoi so khop da bo dau, chu thuong. */
const AREA_PREFIX = /^(?:phuong|xa|thi tran|dac khu|tinh|thanh pho|tp\.?|p\.)\s*(?=\S)/;

type AreaOption = { id: string; name: string };
/** Dia chi cu co the thuoc tinh/xa khong con trong danh muc: van giu muc do de hien dung ten. */
const areaOptions = (
  areas: readonly AreaOption[] | undefined,
  saved: AreaOption | null | undefined,
): ComboboxOption[] =>
  [...(saved && !areas?.some((area) => area.id === saved.id) ? [saved] : []), ...(areas ?? [])].map(
    (area) => ({ value: area.id, label: area.name }),
  );

type FieldErrors = Partial<Record<AddressField, string>>;

/** Dia chi khach vua nhap, chua luu vao so: du de mo lai bieu mau ma khong phai nhap lai. */
export interface AddressDraft extends Omit<CreateAddressInput, 'isDefault'> {
  provinceId: string;
}

export function AddressForm({
  address,
  draft,
  isSaving,
  onCancel,
  onSave,
  title,
  submitLabel = 'Lưu địa chỉ',
  allowDefault = true,
  rejection,
}: {
  address?: Address;
  /** Gia tri dau khi sua dia chi chua luu (khach vang lai o trang thanh toan). */
  draft?: AddressDraft;
  isSaving: boolean;
  onCancel?: () => void;
  onSave: (data: CreateAddressInput, draft: AddressDraft) => Promise<void>;
  /** Khach vang lai o trang thanh toan (ADR-236): dia chi khong vao so nen khong co "mac dinh". */
  title?: string;
  submitLabel?: string;
  allowDefault?: boolean;
  /** Loi don vi van chuyen tu choi dia chi nay (ADR-239), vd tu trang thanh toan: hien san duoi dung o. */
  rejection?: unknown;
}) {
  const [recipientName, setRecipientName] = useState(
    address?.recipientName ?? draft?.recipientName ?? '',
  );
  const [phone, setPhone] = useState(address?.phone ?? draft?.phone ?? '');
  const [provinceId, setProvinceId] = useState(
    address?.administrativeArea.province?.id ?? draft?.provinceId ?? '',
  );
  const [communeId, setCommuneId] = useState(
    address?.administrativeAreaId ?? draft?.administrativeAreaId ?? '',
  );
  const [detailAddress, setDetailAddress] = useState(
    address?.detailAddress ?? draft?.detailAddress ?? '',
  );
  const [postalCode, setPostalCode] = useState(address?.postalCode ?? draft?.postalCode ?? '');
  const [isDefault, setIsDefault] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>(() => {
    const field = addressRejectionField(rejection);
    return field && rejection instanceof Error ? { [field]: rejection.message } : {};
  });
  const idPrefix = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const provinceInputId = `${idPrefix}-province`;
  const communeInputId = `${idPrefix}-commune`;
  const errorId = (field: AddressField) => `${idPrefix}-${field}-error`;
  // ADR-239: loi nam duoi dung o, o do co aria-invalid va tro toi cau loi de trinh doc man hinh doc.
  const invalid = (field: AddressField) =>
    fieldErrors[field] ? { 'aria-invalid': true as const, 'aria-describedby': errorId(field) } : {};
  const fieldError = (field: AddressField): ReactNode =>
    fieldErrors[field] ? (
      <span className={styles.fieldError} id={errorId(field)} role="alert">
        {fieldErrors[field]}
      </span>
    ) : null;
  const clearField = (field: AddressField) =>
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });

  const provinces = useQuery({
    queryKey: areaKeys.provinces(),
    queryFn: () => listAdministrativeAreas(),
  });
  const communes = useQuery({
    queryKey: areaKeys.communes(provinceId),
    queryFn: () => listAdministrativeAreas(provinceId),
    enabled: Boolean(provinceId),
  });
  const unchangedArea = Boolean(address && communeId === address.administrativeAreaId);
  const savedProvince = address?.administrativeArea.province;
  const savedCommune = address?.administrativeArea;
  const provinceOptions = areaOptions(provinces.data, savedProvince);
  const communeOptions = areaOptions(
    communes.data,
    provinceId === savedProvince?.id ? savedCommune : null,
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const name = recipientName.trim();
    const number = phone.trim();
    const detail = detailAddress.trim();
    const postal = postalCode.trim();

    const errors: FieldErrors = {};
    const nameProblem = recipientNameError(name);
    if (nameProblem) errors.recipientName = nameProblem;
    const phoneProblem = phoneError(number);
    if (phoneProblem) errors.phone = phoneProblem;
    if (
      !provinceId ||
      !communeId ||
      (!unchangedArea && !communes.data?.some((area) => area.id === communeId))
    ) {
      errors.area = provinceId ? ADDRESS_RULE_TEXT.commune : ADDRESS_RULE_TEXT.area;
    }
    const detailProblem = detailAddressError(detail);
    if (detailProblem) errors.detailAddress = detailProblem;
    if (postal && !/^[A-Za-z0-9 -]{1,10}$/.test(postal))
      errors.postalCode = ADDRESS_RULE_TEXT.postalCode;
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      // Nut luu nam cuoi bieu mau: dua khach ve dung o dau tien con thieu.
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]:enabled')?.focus(),
      );
      return;
    }

    try {
      const input = {
        recipientName: name,
        phone: number,
        administrativeAreaId: communeId,
        detailAddress: detail,
        postalCode: postal || null,
      };
      await onSave(
        { ...input, ...(!address && allowDefault ? { isDefault } : {}) },
        { ...input, provinceId },
      );
    } catch (error) {
      // Don vi van chuyen tu choi mot o (ADR-239): hien cau may chu duoi dung o do.
      const rejected = addressRejectionField(error);
      if (rejected && error instanceof ApiError) {
        setFieldErrors({ [rejected]: error.message });
      } else if (error instanceof ApiError && error.body.statusCode === 422) {
        setFieldErrors({ area: 'Xã đã chọn không còn hợp lệ. Vui lòng chọn lại tỉnh và xã.' });
      } else {
        setFormError('Không thể lưu địa chỉ. Vui lòng kiểm tra dữ liệu và thử lại.');
      }
    }
  }

  return (
    <div className={styles.panel}>
      <h2>{title ?? (address ? 'Sửa địa chỉ' : 'Thêm địa chỉ')}</h2>
      {provinces.isPending && <Loading label="Đang tải danh sách tỉnh…" />}
      {provinces.isError && (
        <ErrorNote
          label="Không tải được danh sách tỉnh."
          onRetry={() => void provinces.refetch()}
        />
      )}
      {provinces.data?.length === 0 && (
        <p className="state" role="status">
          Chưa có dữ liệu tỉnh/xã.{' '}
          {address ? 'Bạn vẫn có thể sửa các thông tin khác.' : 'Chưa thể tạo địa chỉ.'}
        </p>
      )}
      {/* Tu kiem moi o bang cau tieng Viet duoi tung o (fieldErrors), khong dung popup cua trinh duyet. */}
      <form
        ref={formRef}
        className={styles.form}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <div className={styles.formGrid}>
          <div className={styles.fieldGroup}>
            <label className={styles.label}>
              Tên người nhận
              <input
                className={styles.input}
                value={recipientName}
                onChange={(event) => {
                  setRecipientName(event.target.value);
                  clearField('recipientName');
                }}
                maxLength={100}
                autoComplete="name"
                required
                {...invalid('recipientName')}
              />
            </label>
            {fieldError('recipientName')}
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.label}>
              Số điện thoại
              <input
                className={styles.input}
                type="tel"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  clearField('phone');
                }}
                inputMode="numeric"
                maxLength={10}
                autoComplete="tel"
                required
                {...invalid('phone')}
              />
            </label>
            {fieldError('phone')}
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor={provinceInputId}>
              Tỉnh / thành phố
            </label>
            <Combobox
              id={provinceInputId}
              label="Tỉnh / thành phố"
              options={provinceOptions}
              value={provinceId}
              onChange={(next) => {
                setProvinceId(next);
                setCommuneId('');
                clearField('area');
              }}
              placeholder="Gõ hoặc chọn tỉnh / thành phố"
              ignorePrefix={AREA_PREFIX}
              required
              disabled={provinces.isPending || provinces.isError || provinces.data?.length === 0}
              {...(provinceId ? {} : invalid('area'))}
            />
          </div>
          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor={communeInputId}>
              Xã / phường
            </label>
            <Combobox
              id={communeInputId}
              label="Xã / phường"
              options={communeOptions}
              value={communeId}
              onChange={(next) => {
                setCommuneId(next);
                clearField('area');
              }}
              placeholder={
                communes.isFetching
                  ? 'Đang tải xã…'
                  : provinceId
                    ? 'Gõ hoặc chọn xã / phường'
                    : 'Chọn tỉnh / thành phố trước'
              }
              ignorePrefix={AREA_PREFIX}
              required
              disabled={
                !provinceId || communes.isPending || communes.isError || !communes.data?.length
              }
              {...invalid('area')}
            />
            {fieldError('area')}
          </div>
        </div>
        {provinceId && communes.isError && (
          <ErrorNote label="Không tải được danh sách xã." onRetry={() => void communes.refetch()} />
        )}
        {provinceId && communes.data?.length === 0 && !unchangedArea && (
          <p className="state">Tỉnh này chưa có xã giao hàng khả dụng.</p>
        )}
        <div className={styles.fieldGroup}>
          <label className={styles.label}>
            Địa chỉ chi tiết
            <input
              className={styles.input}
              value={detailAddress}
              onChange={(event) => {
                setDetailAddress(event.target.value);
                clearField('detailAddress');
              }}
              maxLength={255}
              autoComplete="street-address"
              placeholder="Số nhà, tên đường hoặc thôn, ấp"
              required
              {...invalid('detailAddress')}
            />
          </label>
          {fieldError('detailAddress')}
        </div>
        <div className={styles.fieldGroup}>
          <label className={styles.label}>
            Mã bưu chính (không bắt buộc)
            <input
              className={styles.input}
              value={postalCode}
              onChange={(event) => {
                setPostalCode(event.target.value);
                clearField('postalCode');
              }}
              maxLength={10}
              autoComplete="postal-code"
              {...invalid('postalCode')}
            />
          </label>
          {fieldError('postalCode')}
        </div>
        {!address && allowDefault && (
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(event) => setIsDefault(event.target.checked)}
            />{' '}
            Đặt làm địa chỉ mặc định
          </label>
        )}
        {formError && (
          <p className={styles.error} role="alert">
            {formError}
          </p>
        )}
        <div className={styles.actions}>
          <button
            type="submit"
            className={styles.save}
            disabled={isSaving || (!unchangedArea && !provinces.data?.length)}
          >
            {isSaving ? 'Đang lưu…' : submitLabel}
          </button>
          {onCancel && (
            <button
              type="button"
              className={styles.secondary}
              onClick={onCancel}
              disabled={isSaving}
            >
              Hủy
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
