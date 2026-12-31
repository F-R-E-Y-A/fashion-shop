import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Combobox, type ComboboxOption, filterOptions } from './Combobox.js';

const PREFIX = /^(?:phuong|xa|p\.)\s*(?=\S)/;
const options: ComboboxOption[] = [
  { value: '1', label: 'Phường An Phú' },
  { value: '2', label: 'Phường Phú Nhuận' },
  { value: '3', label: 'Phường Phú Thọ' },
  { value: '4', label: 'Xã Đông Thạnh' },
];
const names = (query: string) =>
  filterOptions(options, query, PREFIX).map((option) => option.label);

function setup(initial = '') {
  const onChange = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <>
        <label htmlFor="xa">Xã / phường</label>
        <Combobox
          id="xa"
          label="Xã / phường"
          options={options}
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
          ignorePrefix={PREFIX}
        />
        <button type="button">Ngoài</button>
      </>
    );
  }
  render(<Host />);
  return { onChange, box: screen.getByRole('combobox', { name: 'Xã / phường' }) };
}

describe('filterOptions', () => {
  it('go khong dau, co hay khong tien to deu khop; ten bat dau bang chuoi go dung truoc', () => {
    expect(names('phu')).toEqual(['Phường Phú Nhuận', 'Phường Phú Thọ', 'Phường An Phú']);
    expect(names('phường phú nhuận')).toEqual(['Phường Phú Nhuận']);
    expect(names('p.phu nhuan')).toEqual(['Phường Phú Nhuận']);
    expect(names('dong')).toEqual(['Xã Đông Thạnh']);
    expect(names('phuong')).toHaveLength(3);
    expect(names('khong co')).toEqual([]);
    expect(names('  ')).toHaveLength(4);
  });
});

describe('Combobox', () => {
  it('go de loc, mui ten va Enter de chon, khong gui bieu mau', async () => {
    const user = userEvent.setup();
    const { onChange, box } = setup();
    await user.type(box, 'phu');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('3');
    expect(box).toHaveValue('Phường Phú Thọ');
    expect(box).toHaveAttribute('aria-expanded', 'false');
  });

  it('roi o khi chi con mot muc khop thi chon luon; go sai thi tra ve muc cu', async () => {
    const user = userEvent.setup();
    const { onChange, box } = setup('1');
    await user.clear(box);
    await user.type(box, 'nhuan');
    await user.click(screen.getByRole('button', { name: 'Ngoài' }));
    expect(onChange).toHaveBeenLastCalledWith('2');

    await user.clear(box);
    await user.type(box, 'zzz');
    expect(screen.getByRole('status')).toHaveTextContent('Không tìm thấy');
    await user.tab();
    expect(box).toHaveValue('Phường Phú Nhuận');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('Esc dong danh sach va giu muc dang chon', async () => {
    const user = userEvent.setup();
    const { box } = setup('4');
    await user.click(box);
    expect(screen.getByRole('option', { name: 'Xã Đông Thạnh' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(box).toHaveValue('Xã Đông Thạnh');
  });
});
