import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { AdminChart, ChartOptions } from './admin-sizing.types.js';
import { AdminChartEditor } from './AdminChartEditor.js';

const options: ChartOptions = {
  sizes: [{ id: 'm', code: 'M', sortOrder: 1, system: 'ALPHA' }],
  measurements: [
    { code: 'HEIGHT', name: 'Chiều cao', unit: 'cm', kind: 'BODY', howToMeasure: '', sortOrder: 1 },
  ],
  categories: [],
};
const chart: AdminChart = {
  ...options,
  id: 'chart',
  name: 'Áo thun',
  fit: 'REGULAR',
  note: null,
  categoryId: null,
  isActive: true,
  version: 1,
  entries: [{ sizeId: 'm', measurementCode: 'HEIGHT', minValue: 160, maxValue: 170 }],
};

describe('Admin chart grid', () => {
  it('UC-04.2/AC12 không gửi ô đảo min/max, gửi khoảng hợp lệ cả khi bằng nhau', () => {
    const save = vi.fn();
    render(<AdminChartEditor chart={chart} options={options} busy={false} onSave={save} />);
    fireEvent.change(screen.getByLabelText('M · Chiều cao · nhỏ nhất'), {
      target: { value: '171' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bảng cỡ' }));
    expect(screen.getByRole('alert')).toHaveTextContent('số nhỏ nhất ≤ số lớn nhất');
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('M · Chiều cao · lớn nhất'), {
      target: { value: '171' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bảng cỡ' }));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        entries: [{ sizeId: 'm', measurementCode: 'HEIGHT', minValue: 171, maxValue: 171 }],
      }),
    );
  });
});
