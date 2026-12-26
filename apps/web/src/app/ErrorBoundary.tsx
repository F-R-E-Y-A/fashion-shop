import { Component, type ErrorInfo, type ReactNode } from 'react';

function isChunkLoadError(error: Error): boolean {
  const text = `${error.name} ${error.message}`.toLowerCase();
  return (
    text.includes('chunkloaderror') ||
    text.includes('loading chunk') ||
    text.includes('failed to fetch dynamically imported module') ||
    text.includes('importing a module script failed') ||
    text.includes('error loading dynamically imported module')
  );
}

/**
 * Luoi an toan cuoi cung: mot loi khong bat duoc trong mot trang chi lam hong trang do,
 * khong lam trang trang ca ung dung va khong lo chi tiet loi ky thuat cho nguoi dung.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Loi khong bat duoc o giao dien:', error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    const chunkError = isChunkLoadError(error);

    return (
      <div className="page-state">
        <div>
          <p className="eyebrow">
            {chunkError ? 'Phiên bản mới vừa được cập nhật' : 'Đã xảy ra sự cố'}
          </p>
          <h1>
            {chunkError ? 'Cần tải lại trang để cập nhật' : 'Trang tạm thời không hiển thị được'}
          </h1>
          <p role="alert">
            {chunkError
              ? 'Trình duyệt đang giữ tệp phiên bản cũ. Vui lòng tải lại trang để tiếp tục.'
              : 'Đã xảy ra sự cố ngoài ý muốn. Bạn có thể tải lại trang hoặc quay về trang chủ.'}
          </p>
          <div className="page-state-actions">
            <button
              type="button"
              className="button-primary"
              onClick={() => window.location.reload()}
            >
              Tải lại trang
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={() => this.setState({ error: null })}
            >
              Thử lại
            </button>
            <a className="button-secondary" href="/">
              Về trang chủ
            </a>
          </div>
        </div>
      </div>
    );
  }
}
