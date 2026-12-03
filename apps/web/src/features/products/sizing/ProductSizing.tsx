import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { useOptionalAuth } from '@/features/account';

import { FindMySize } from './FindMySize.js';
import styles from './ProductSizing.module.css';
import { SizeChartTabs } from './SizeChartTabs.js';
import type { SizeChart, SizeRecommendation } from './sizing.types.js';

function SizingDrawer({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      root.style.overflow = previous;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.drawer}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className={styles.header}>
        <h2 id={titleId}>{title}</h2>
        <button type="button" onClick={onClose} aria-label="Đóng ngăn kéo">
          Đóng
        </button>
      </header>
      {children}
    </dialog>
  );
}

interface Props {
  productId: string;
  chart: SizeChart;
  colorCode: string | null;
  onChoose(code: string): void;
}

function SizingControls({ productId, chart, colorCode, onChoose }: Props) {
  const [panel, setPanel] = useState<'chart' | 'recommend' | null>(null);
  const [result, setResult] = useState<SizeRecommendation | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setPanel(null);
    window.requestAnimationFrame(() => opener.current?.focus());
  };
  return (
    <div className={styles.sizing}>
      <div className={styles.actions}>
        <button
          type="button"
          onClick={(event) => {
            opener.current = event.currentTarget;
            setPanel('chart');
          }}
        >
          Bảng cỡ
        </button>
        <button
          type="button"
          onClick={(event) => {
            opener.current = event.currentTarget;
            setPanel('recommend');
          }}
        >
          {result?.sizeCode ? `Gợi ý: ${result.sizeCode}` : 'Tìm cỡ của tôi'}
        </button>
      </div>
      {panel && (
        <SizingDrawer title={panel === 'chart' ? 'Bảng cỡ' : 'Tìm cỡ của tôi'} onClose={close}>
          {panel === 'chart' ? (
            <>
              <SizeChartTabs chart={chart} />
              <button
                type="button"
                className={styles.primary}
                onClick={() => setPanel('recommend')}
              >
                Tìm cỡ của tôi
              </button>
            </>
          ) : (
            <FindMySize
              productId={productId}
              colorCode={colorCode}
              result={result}
              onResult={setResult}
              onEdit={() => setResult(null)}
              onChoose={(code) => {
                onChoose(code);
                close();
              }}
            />
          )}
        </SizingDrawer>
      )}
    </div>
  );
}

export function ProductSizing(props: Props) {
  const auth = useOptionalAuth();
  return (
    <SizingControls
      key={JSON.stringify([
        props.productId,
        props.colorCode,
        auth?.user?.id,
        auth?.getSessionEpoch(),
      ])}
      {...props}
    />
  );
}
