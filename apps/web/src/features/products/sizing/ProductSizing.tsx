import { useState } from 'react';

import { useOptionalAuth } from '@/features/account';

import { FindMySize } from './FindMySize.js';
import styles from './ProductSizing.module.css';
import { SizeChartTabs } from './SizeChartTabs.js';
import type { SizeChart, SizeRecommendation } from './sizing.types.js';

interface Props {
  productId: string;
  chart: SizeChart;
  colorCode: string | null;
  /** Co dang chon o trang, de hang do noi len trong bang co. */
  selectedSize?: string | null;
  onChoose(code: string): void;
}

/**
 * Bang co va goi y co gop lam mot khoi (V2.1): nhap so do o tren, bang co ngay duoi; co duoc goi y
 * sang len trong bang kem nhan "Goi y". Khoi nam trong muc xep gap cua trang chi tiet nen khong con
 * ngan keo rieng.
 */
function SizingPanel({ productId, chart, colorCode, selectedSize, onChoose }: Props) {
  const [result, setResult] = useState<SizeRecommendation | null>(null);
  // Goi y tam theo thanh keo: hang co sang len ngay ca khi khach chua gui buoc 2.
  const [live, setLive] = useState<SizeRecommendation | null>(null);
  return (
    <div className={styles.sizing}>
      <div className={styles.finder}>
        <FindMySize
          productId={productId}
          colorCode={colorCode}
          result={result}
          onResult={setResult}
          onEdit={() => setResult(null)}
          live={live}
          onLive={setLive}
          onChoose={onChoose}
        />
      </div>
      <SizeChartTabs chart={chart} suggested={(result ?? live)?.sizeCode} selected={selectedSize} />
    </div>
  );
}

export function ProductSizing(props: Props) {
  const auth = useOptionalAuth();
  return (
    <SizingPanel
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
