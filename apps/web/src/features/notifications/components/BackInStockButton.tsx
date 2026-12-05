import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';

import { ApiError, type ApiRequestOptions, sessionQueryKeys, shouldRetryRequest } from '@/core';
import { useOptionalAuth } from '@/features/account';

type ViewerRequest = <T>(
  path: string,
  options?: Omit<ApiRequestOptions, 'accessToken'>,
) => Promise<T>;

interface BackInStockStatus {
  subscribed: boolean;
}

interface BackInStockButtonProps {
  variantId: string;
  className?: string;
  /**
   * May chu bao bien the da co hang lai hoac da ngung ban: du lieu trang da cu, trang tai lai san
   * pham de doi ve nut them vao gio hay an bien the.
   */
  onStale?: () => void;
}

/** Duoi goc `session`: het phien hay doi tai khoan thi AuthProvider xoa cung du lieu rieng khac. */
const backInStockKey = (viewerId: string, variantId: string) =>
  [...sessionQueryKeys.scope('back-in-stock'), viewerId, variantId] as const;

/** Giu cung chieu cao dong goi y voi nut them vao gio: doi bien the khong lam cot thong tin nhay. */
const HINT_STYLE = { minHeight: '2.4em' } as const;
const NOTE_STYLE = { margin: '4px 0 0' } as const;
const HINT = 'Nhận thông báo và email khi biến thể này có hàng trở lại.';

/**
 * "Bao khi co hang" thay nut them vao gio khi bien the da het hang (UC-13.4, ADR-194). Khach vang
 * lai duoc dua toi dang nhap roi quay ve dung bien the dang xem.
 */
export function BackInStockButton({ variantId, className, onStale }: BackInStockButtonProps) {
  const auth = useOptionalAuth();
  const location = useLocation();
  if (auth?.user) {
    return (
      <ViewerBackInStock
        // Doi bien the thi lam moi trang thai: loi hay luot bam cua bien the truoc khong o lai.
        key={variantId}
        viewerId={auth.user.id}
        request={auth.authenticatedRequest}
        variantId={variantId}
        className={className}
        onStale={onStale}
      />
    );
  }
  if (auth?.isLoading) {
    // Dang khoi phuc phien: chua biet co dang nhap khong, chua hien lien ket dang nhap.
    return (
      <>
        <button type="button" className={className} disabled>
          Báo khi có hàng
        </button>
        <div style={HINT_STYLE} />
      </>
    );
  }
  return (
    <>
      <Link className={className} to="/login" state={{ from: location.pathname + location.search }}>
        Đăng nhập để nhận báo có hàng
      </Link>
      <div style={HINT_STYLE}>
        <small>{HINT}</small>
      </div>
    </>
  );
}

function ViewerBackInStock({
  viewerId,
  request,
  variantId,
  className,
  onStale,
}: BackInStockButtonProps & { viewerId: string; request: ViewerRequest }) {
  const queryClient = useQueryClient();
  const key = backInStockKey(viewerId, variantId);
  const path = `/back-in-stock/${encodeURIComponent(variantId)}`;
  const status = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => request<BackInStockStatus>(path, { signal }),
    retry: shouldRetryRequest,
  });
  // PUT va DELETE deu idempotent: khong doc duoc trang thai thi bam van an toan.
  const toggle = useMutation({
    mutationFn: (subscribe: boolean) =>
      subscribe
        ? request<BackInStockStatus>(path, { method: 'PUT' })
        : request<void>(path, { method: 'DELETE' }).then(() => ({ subscribed: false })),
    onSuccess: (data) => queryClient.setQueryData(key, data),
    onError: (error) => {
      if (isStale(error)) onStale?.();
    },
  });

  const subscribed = status.data?.subscribed ?? false;
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={status.isPending || toggle.isPending}
        onClick={() => toggle.mutate(!subscribed)}
      >
        {toggle.isPending ? 'Đang lưu…' : subscribed ? 'Hủy báo có hàng' : 'Báo khi có hàng'}
      </button>
      <div style={HINT_STYLE}>
        {toggle.isError ? (
          <p role="alert" style={NOTE_STYLE}>
            {toggle.error instanceof ApiError
              ? toggle.error.message
              : 'Không lưu được đăng ký báo có hàng. Vui lòng thử lại.'}
          </p>
        ) : subscribed ? (
          <p role="status" style={NOTE_STYLE}>
            Đã đăng ký. Bạn sẽ nhận thông báo và email khi có hàng trở lại.
          </p>
        ) : (
          <small>{HINT}</small>
        )}
      </div>
    </>
  );
}

/** 409 VARIANT_IN_STOCK hay 404: bien the da co hang lai hoac ngung ban tu luc trang tai. */
function isStale(error: Error): boolean {
  return (
    error instanceof ApiError &&
    (error.body.code === 'VARIANT_IN_STOCK' || error.body.statusCode === 404)
  );
}
