import { type FormEvent, useState } from 'react';

import { ErrorNote } from '@/ui';

import {
  type AdminChart,
  chartFitLabels,
  type ChartInput,
  type ChartOptions,
} from './admin-sizing.types.js';
import styles from './AdminSizing.module.css';
import type { ChartCell, ChartFit } from './sizing.types.js';

type Cell = { min: string; max: string };
const cellKey = (sizeId: string, code: string) => `${sizeId}/${code}`;

function encodeCells(cells: ChartCell[]) {
  return Object.fromEntries(
    cells.map((cell) => [
      cellKey(cell.sizeId, cell.measurementCode),
      { min: String(cell.minValue), max: String(cell.maxValue) },
    ]),
  );
}

function decodeCells(
  cells: Record<string, Cell>,
  rows: string[],
  columns: string[],
): ChartCell[] | string {
  const output: ChartCell[] = [];
  for (const sizeId of rows) {
    for (const measurementCode of columns) {
      const cell = cells[cellKey(sizeId, measurementCode)];
      if (!cell || (!cell.min && !cell.max)) continue;
      const minValue = Number(cell.min);
      const maxValue = Number(cell.max);
      if (
        !cell.min ||
        !cell.max ||
        !Number.isInteger(minValue) ||
        !Number.isInteger(maxValue) ||
        minValue < 1 ||
        minValue > maxValue ||
        maxValue > 400
      ) {
        return 'Mỗi ô có dữ liệu cần đủ hai số nguyên từ 1 đến 400 và số nhỏ nhất ≤ số lớn nhất.';
      }
      output.push({ sizeId, measurementCode, minValue, maxValue });
    }
  }
  if (!output.length) return 'Nhập ít nhất một khoảng số đo.';
  if (output.length > 300) return 'Bảng cỡ có tối đa 300 khoảng số đo.';
  return output;
}

export function AdminChartEditor({
  chart,
  options,
  busy,
  onSave,
}: {
  chart?: AdminChart;
  options: ChartOptions;
  busy: boolean;
  onSave(input: ChartInput): void;
}) {
  const [name, setName] = useState(chart?.name ?? '');
  const [fit, setFit] = useState<ChartFit>(chart?.fit ?? 'REGULAR');
  const [categoryId, setCategoryId] = useState(chart?.categoryId ?? '');
  const [note, setNote] = useState(chart?.note ?? '');
  const [isActive, setActive] = useState(chart?.isActive ?? true);
  const [rows, setRows] = useState(chart?.sizes.map(({ id }) => id) ?? []);
  const [columns, setColumns] = useState(chart?.measurements.map(({ code }) => code) ?? []);
  const [cells, setCells] = useState(() => encodeCells(chart?.entries ?? []));
  const [error, setError] = useState('');
  const selectedSizes = options.sizes.filter(({ id }) => rows.includes(id));
  const selectedMeasurements = options.measurements.filter(({ code }) => columns.includes(code));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entries = decodeCells(cells, rows, columns);
    if (typeof entries === 'string' || !name.trim()) {
      setError(typeof entries === 'string' ? entries : 'Nhập tên bảng cỡ.');
      return;
    }
    setError('');
    onSave({
      name: name.trim(),
      fit,
      categoryId: categoryId || null,
      note: note.trim() || null,
      isActive,
      entries,
    });
  }

  return (
    <form className={styles.panel} onSubmit={submit}>
      <h2>{chart ? 'Sửa bảng cỡ' : 'Tạo bảng cỡ'}</h2>
      <fieldset className={styles.fields} disabled={busy}>
        <label className={styles.field}>
          <span>Tên bảng</span>
          <input
            required
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span>Phom</span>
          <select value={fit} onChange={(event) => setFit(event.target.value as ChartFit)}>
            {Object.entries(chartFitLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Bảng mặc định của danh mục</span>
          <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">Không đặt mặc định</option>
            {options.categories.map(({ id, name, slug, defaultSizeChartId }) => (
              <option
                key={id}
                value={id}
                disabled={Boolean(defaultSizeChartId && defaultSizeChartId !== chart?.id)}
              >
                {name} ({slug})
                {defaultSizeChartId && defaultSizeChartId !== chart?.id ? ' · đã có bảng' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Ghi chú cho khách</span>
          <textarea
            rows={2}
            maxLength={1500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setActive(event.target.checked)}
          />
          Đang hoạt động
        </label>
      </fieldset>
      <fieldset className={styles.choices} disabled={busy}>
        <legend>Cỡ trong bảng</legend>
        {options.sizes.map(({ id, code }) => (
          <label key={id} className={styles.check}>
            <input
              type="checkbox"
              checked={rows.includes(id)}
              onChange={(event) =>
                setRows(event.target.checked ? [...rows, id] : rows.filter((row) => row !== id))
              }
            />
            {code}
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.choices} disabled={busy}>
        <legend>Loại số đo</legend>
        {options.measurements.map(({ code, name, kind }) => (
          <label key={code} className={styles.check}>
            <input
              type="checkbox"
              checked={columns.includes(code)}
              onChange={(event) =>
                setColumns(
                  event.target.checked
                    ? [...columns, code]
                    : columns.filter((column) => column !== code),
                )
              }
            />
            {name} ({kind === 'BODY' ? 'cơ thể' : 'sản phẩm'})
          </label>
        ))}
      </fieldset>
      {selectedSizes.length > 0 && selectedMeasurements.length > 0 && (
        <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Lưới sửa số đo">
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Cỡ</th>
                {selectedMeasurements.map(({ code, name, unit }) => (
                  <th key={code} scope="col">
                    {name} ({unit})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {selectedSizes.map((size) => (
                <tr key={size.id}>
                  <th scope="row">{size.code}</th>
                  {selectedMeasurements.map(({ code, name, unit }) => {
                    const key = cellKey(size.id, code);
                    const cell = cells[key] ?? { min: '', max: '' };
                    return (
                      <td key={code} data-label={`${name} (${unit})`}>
                        <div className={styles.range}>
                          <input
                            type="number"
                            min={1}
                            max={400}
                            aria-label={`${size.code} · ${name} · nhỏ nhất`}
                            placeholder="Tối thiểu"
                            disabled={busy}
                            value={cell.min}
                            onChange={(event) =>
                              setCells({ ...cells, [key]: { ...cell, min: event.target.value } })
                            }
                          />
                          <span aria-hidden="true">–</span>
                          <input
                            type="number"
                            min={1}
                            max={400}
                            aria-label={`${size.code} · ${name} · lớn nhất`}
                            placeholder="Tối đa"
                            disabled={busy}
                            value={cell.max}
                            onChange={(event) =>
                              setCells({ ...cells, [key]: { ...cell, max: event.target.value } })
                            }
                          />
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <ErrorNote label={error} />}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? 'Đang xử lý…' : 'Lưu bảng cỡ'}
        </button>
      </div>
    </form>
  );
}
