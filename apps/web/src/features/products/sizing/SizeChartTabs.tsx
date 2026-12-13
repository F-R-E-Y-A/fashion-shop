import { type KeyboardEvent, useId, useState } from 'react';

import styles from './ProductSizing.module.css';
import type { Measurement, SizeChart } from './sizing.types.js';

const tabs = ['Số đo cơ thể', 'Số đo sản phẩm', 'Cách đo'] as const;

function MeasurementTable({
  chart,
  measurements,
  suggested,
  selected,
}: {
  chart: SizeChart;
  measurements: Measurement[];
  suggested?: string | null;
  selected?: string | null;
}) {
  if (!measurements.length) return <p>Chưa có số đo cho mục này.</p>;
  const cells = new Map(
    chart.entries.map((cell) => [`${cell.sizeId}/${cell.measurementCode}`, cell]),
  );
  return (
    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Bảng số đo">
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Cỡ</th>
            {measurements.map(({ code, name, unit }) => (
              <th key={code} scope="col">
                {name} ({unit})
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chart.sizes.map((size) => (
            <tr
              key={size.id}
              data-suggested={size.code === suggested || undefined}
              data-selected={size.code === selected || undefined}
            >
              <th scope="row">
                {size.code}
                {size.code === suggested && <span className={styles.suggestTag}>Gợi ý</span>}
              </th>
              {measurements.map(({ code }) => {
                const cell = cells.get(`${size.id}/${code}`);
                const text =
                  cell &&
                  (cell.minValue === cell.maxValue
                    ? cell.minValue
                    : `${cell.minValue}–${cell.maxValue}`);
                return <td key={code}>{text ?? '—'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MeasurementIllustration({ measurements }: { measurements: Measurement[] }) {
  const codes = new Set(measurements.map(({ code }) => code));
  const shape =
    codes.has('INSEAM') || (codes.has('GARMENT_WAIST') && !codes.has('GARMENT_CHEST'))
      ? 'trousers'
      : codes.has('GARMENT_CHEST')
        ? 'top'
        : null;
  if (!shape) return null;
  const horizontal = shape === 'top' ? 'Ngang ngực' : 'Ngang eo';
  const insideLeg = shape === 'trousers' && codes.has('INSEAM');
  const vertical = insideLeg ? 'Dài trong ống' : 'Dài sản phẩm';
  return (
    <figure className={styles.measureIllustration} aria-hidden="true">
      <div className={styles.diagram} data-shape={shape} data-inseam={insideLeg}>
        <span className={styles.silhouette} />
        <span className={styles.horizontalGuide}>
          <span>{horizontal}</span>
        </span>
        {(insideLeg || codes.has('LENGTH')) && (
          <span className={styles.verticalGuide}>
            <span>{vertical}</span>
          </span>
        )}
      </div>
    </figure>
  );
}

export function SizeChartTabs({
  chart,
  suggested,
  selected,
}: {
  chart: SizeChart;
  /** Co duoc goi y theo so do: hang do sang len kem nhan "Goi y". */
  suggested?: string | null;
  /** Co dang chon o trang chi tiet. */
  selected?: string | null;
}) {
  const id = useId();
  const [tab, setTab] = useState(0);
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    const offsets = { ArrowLeft: -1, ArrowRight: 1 };
    const offset = offsets[event.key as keyof typeof offsets];
    if (!offset && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : (tab + offset + tabs.length) % tabs.length;
    setTab(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }
  return (
    <>
      <p className={styles.chartName}>{chart.name}</p>
      <div role="tablist" aria-label="Nội dung bảng cỡ" className={styles.tabs}>
        {tabs.map((label, index) => (
          <button
            type="button"
            key={label}
            role="tab"
            id={`${id}-tab-${index}`}
            aria-selected={index === tab}
            aria-controls={`${id}-panel-${index}`}
            tabIndex={index === tab ? 0 : -1}
            onClick={() => setTab(index)}
            onKeyDown={onTabKey}
          >
            {label}
          </button>
        ))}
      </div>
      {tabs.map((label, index) => (
        <div
          key={label}
          id={`${id}-panel-${index}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${index}`}
          hidden={index !== tab}
          tabIndex={0}
        >
          {index === 2 ? (
            <>
              <MeasurementIllustration measurements={chart.measurements} />
              <dl className={styles.instructions}>
                {chart.measurements.map(({ code, name, howToMeasure }) => (
                  <div key={code}>
                    <dt>{name}</dt>
                    <dd>{howToMeasure}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <MeasurementTable
              chart={chart}
              measurements={chart.measurements.filter(
                ({ kind }) => kind === (index === 0 ? 'BODY' : 'GARMENT'),
              )}
              suggested={suggested}
              selected={selected}
            />
          )}
        </div>
      ))}
      {chart.note && <p className={styles.note}>{chart.note}</p>}
    </>
  );
}
