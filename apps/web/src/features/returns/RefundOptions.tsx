import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { formatPrice } from '@/core';
import { useAuth } from '@/features/account';
import { ErrorNote, Loading } from '@/ui';

import styles from './Returns.module.css';
import { useUploadReturnPhoto } from './use-returns.js';

type Channel = 'BANK_TRANSFER' | 'VOUCHER';
type Bank = { bin: string; name: string };
type Instruction = {
  id: string;
  channel: Channel;
  status: string;
  accountLast4: string | null;
  voucherCode: string | null;
};
type Item = { paymentId: string; amount: string; instruction: Instruction | null };
type Options = { banks: Bank[]; items: Item[] };

export function RefundOptions({
  orderId,
  admin = false,
  returnId,
  onChange,
}: {
  orderId: string;
  admin?: boolean;
  returnId?: string;
  onChange?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Khach (trang don, trang tra hang) nhan khoi phang V2.1; quan tri giu nguyen giao dien cu.
  const details = (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{admin ? 'Xử lý kênh hoàn khách đã chọn' : 'Kênh nhận hoàn và voucher'}</summary>
      {open && (
        <OptionsBody
          key={orderId + String(admin) + (returnId ?? '')}
          orderId={orderId}
          admin={admin}
          returnId={returnId}
          onChange={onChange}
        />
      )}
    </details>
  );
  return admin ? details : <div className={styles.refund}>{details}</div>;
}
function OptionsBody({
  orderId,
  admin,
  returnId,
  onChange,
}: {
  orderId: string;
  admin: boolean;
  returnId?: string;
  onChange?: () => void;
}) {
  const { user, authenticatedRequest: request } = useAuth();
  const prefix = admin
    ? '/admin/returns/orders/' + orderId + '/refund-options'
    : '/orders/' + orderId + '/returns/refund-options';
  const query = useQuery({
    queryKey: ['session', user?.id, prefix],
    queryFn: ({ signal }) => request<Options>(prefix, { signal }),
    gcTime: 0,
  });
  if (query.isPending) return <Loading />;
  if (query.isError)
    return (
      <ErrorNote label="Không đọc được kênh nhận hoàn." onRetry={() => void query.refetch()} />
    );
  const refresh = () => {
    void query.refetch();
    onChange?.();
  };
  if (returnId)
    return (
      <ChoiceForm
        banks={query.data.banks}
        url={'/returns/' + returnId + '/refund-choice'}
        done={refresh}
      />
    );
  return (
    <>
      {!query.data.items.length && <p>Chưa có khoản hoàn cần chọn kênh.</p>}
      {query.data.items.map((item) => (
        <div key={item.paymentId}>
          {item.amount !== '0' && <p>Số tiền hoàn {formatPrice(item.amount)}</p>}
          {item.instruction ? (
            <>
              <p>
                {item.instruction.channel === 'VOUCHER' ? 'Voucher' : 'Chuyển khoản'}{' '}
                {item.instruction.accountLast4 && '••••' + item.instruction.accountLast4}
              </p>
              {item.instruction.voucherCode && (
                <p>
                  Mã voucher của bạn <strong>{item.instruction.voucherCode}</strong>
                </p>
              )}
              {admin && item.instruction.status === 'PENDING' && (
                <Finish instruction={item.instruction} done={refresh} />
              )}
            </>
          ) : admin ? (
            <p>Chờ khách chọn kênh hoàn.</p>
          ) : (
            <ChoiceForm
              banks={query.data.banks}
              url={prefix + '/' + item.paymentId}
              done={refresh}
            />
          )}
        </div>
      ))}
    </>
  );
}
function ChoiceForm({ banks, url, done }: { banks: Bank[]; url: string; done: () => void }) {
  const { authenticatedRequest: request } = useAuth();
  const [channel, setChannel] = useState<Channel>(banks.length ? 'BANK_TRANSFER' : 'VOUCHER');
  const [bin, setBin] = useState('');
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const mutation = useMutation({
    mutationFn: () =>
      request(url, {
        method: 'POST',
        body: {
          channel,
          ...(channel === 'BANK_TRANSFER'
            ? {
                refundAccount: {
                  bankName: bin,
                  accountNumber: number,
                  accountHolder: name,
                  consent,
                },
              }
            : {}),
        },
      }),
    onSuccess: () => {
      setNumber('');
      setName('');
      setConsent(false);
      done();
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
    >
      <label>
        Kênh hoàn{' '}
        <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
          {banks.length > 0 && <option value="BANK_TRANSFER">Chuyển khoản</option>}
          <option value="VOUCHER">Voucher</option>
        </select>
      </label>
      {channel === 'BANK_TRANSFER' && (
        <fieldset>
          <legend>Tài khoản nhận tiền</legend>
          <label>
            Ngân hàng{' '}
            <select required value={bin} onChange={(e) => setBin(e.target.value)}>
              <option value="">Chọn ngân hàng</option>
              {banks.map((b) => (
                <option key={b.bin} value={b.bin}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Số tài khoản{' '}
            <input
              required
              pattern="[0-9]{6,20}"
              inputMode="numeric"
              autoComplete="off"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
            />
          </label>
          <label>
            Chủ tài khoản{' '}
            <input
              required
              maxLength={120}
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            <input
              required
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />{' '}
            Tôi đồng ý dùng tài khoản này cho lần hoàn tiền này và tạo mã VietQR. Shop xóa thông tin
            sau hạn khiếu nại.
          </label>
        </fieldset>
      )}
      <button disabled={mutation.isPending}>Xác nhận kênh nhận</button>
      {mutation.error && <p role="alert">{mutation.error.message}</p>}
      {mutation.isSuccess && <p role="status">Đã ghi nhận kênh hoàn.</p>}
    </form>
  );
}
function Finish({ instruction, done }: { instruction: Instruction; done: () => void }) {
  const { authenticatedRequest: request } = useAuth();
  const upload = useUploadReturnPhoto();
  const [ref, setRef] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);
  const bank = instruction.channel === 'BANK_TRANSFER';
  const reveal = useMutation({
    mutationFn: () =>
      request<{ accountNumber: string; qrUrl: string }>(
        '/admin/returns/refunds/' + instruction.id + '/account',
        { method: 'POST' },
      ),
    gcTime: 0,
  });
  const finish = useMutation({
    mutationFn: async () =>
      request('/admin/returns/refunds/' + instruction.id + '/complete', {
        method: 'POST',
        body: bank ? { transferReference: ref, receiptKey: await upload(receipt!) } : {},
      }),
    onSuccess: done,
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        finish.mutate();
      }}
    >
      {bank && (
        <>
          <button type="button" onClick={() => reveal.mutate()}>
            Xem tài khoản và VietQR
          </button>
          {reveal.data && (
            <p>
              {reveal.data.accountNumber}
              <img alt="VietQR hoàn tiền" referrerPolicy="no-referrer" src={reveal.data.qrUrl} />
            </p>
          )}
          <label>
            Mã giao dịch{' '}
            <input
              required
              pattern="[A-Za-z0-9._\-]{4,64}"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
            />
          </label>
          <label>
            Ảnh biên lai{' '}
            <input
              type="file"
              required
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
            />
          </label>
        </>
      )}
      <button disabled={finish.isPending}>{bank ? 'Đã hoàn tay' : 'Cấp mã giảm giá'}</button>
      {(finish.error || reveal.error) && (
        <p role="alert">{(finish.error || reveal.error)?.message}</p>
      )}
    </form>
  );
}
