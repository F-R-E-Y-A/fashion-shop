import { useState } from 'react';

import type { ActiveOccasion } from '../settings.api.js';
import { type HomepageOccasionTileConfig, isSafeSettingUrl } from '../settings.types.js';
import styles from './AdminSettingsPage.module.css';
import { type LoadLibrary, MediaLibraryPicker } from './MediaLibraryPicker.js';

/** Cung gioi han voi UpdateHomepageOccasionTileDto va MAX_OCCASION_TILES cua may chu (ADR-218). */
export const MAX_OCCASION_TILES = 8;
export const OCCASION_TILE_LABEL_MAX = 60;
export const OCCASION_TILE_URL_MAX = 500;

/** Loi dau tien cua danh sach o dip mac, hoac null khi gui duoc. */
export function validateOccasionTiles(
  tiles: HomepageOccasionTileConfig[],
  activeCodes: readonly string[] | null,
): string | null {
  if (tiles.length > MAX_OCCASION_TILES) {
    return `Tối đa ${MAX_OCCASION_TILES} ô dịp mặc trên trang chủ.`;
  }
  const seen = new Set<string>();
  for (const [index, tile] of tiles.entries()) {
    const name = `Ô dịp mặc #${index + 1}`;
    if (!tile.occasionCode) return `${name} chưa chọn dịp.`;
    if (seen.has(tile.occasionCode)) return `Mỗi dịp chỉ có một ô; ${name} trùng dịp với ô khác.`;
    seen.add(tile.occasionCode);
    if (activeCodes && !activeCodes.includes(tile.occasionCode)) {
      return `${name} dùng dịp đang tắt. Chọn dịp khác hoặc bỏ ô.`;
    }
    if (tile.label.trim().length > OCCASION_TILE_LABEL_MAX) {
      return `Nhãn ${name} tối đa ${OCCASION_TILE_LABEL_MAX} ký tự.`;
    }
    if (!isSafeSettingUrl(tile.imageUrl)) {
      return `Ảnh ${name} không hợp lệ. Chỉ chấp nhận URL bắt đầu bằng / hoặc http(s)://.`;
    }
  }
  return null;
}

/** Ma o moi theo ma dip (CONG_SO -> cong-so), them so khi trung o san co. */
function tileId(code: string, tiles: HomepageOccasionTileConfig[]): string {
  const base = code.toLowerCase().replace(/_/g, '-').slice(0, 40) || 'occasion';
  const taken = new Set(tiles.map((tile) => tile.id));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function OccasionTilesEditor({
  tiles,
  occasions,
  occasionsFailed,
  disabled,
  onChange,
  loadLibrary,
  libraryKey,
}: {
  tiles: HomepageOccasionTileConfig[];
  /** undefined: dang tai danh sach dip. */
  occasions: ActiveOccasion[] | undefined;
  occasionsFailed: boolean;
  disabled: boolean;
  onChange: (tiles: HomepageOccasionTileConfig[]) => void;
  /** Khong truyen (kho anh tat): chi con o dan URL. */
  loadLibrary?: LoadLibrary;
  libraryKey?: readonly unknown[];
}) {
  const [pickingId, setPickingId] = useState<string | null>(null);
  const nameOf = (code: string) => occasions?.find((o) => o.code === code)?.name;
  const unused = (occasions ?? []).filter((o) => !tiles.some((t) => t.occasionCode === o.code));
  const canAdd = !disabled && tiles.length < MAX_OCCASION_TILES && unused.length > 0;

  const update = (index: number, patch: Partial<HomepageOccasionTileConfig>) =>
    onChange(tiles.map((tile, i) => (i === index ? { ...tile, ...patch } : tile)));
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= tiles.length) return;
    const next = [...tiles];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(target, 0, moved);
    onChange(next);
  };
  const add = () => {
    const first = unused[0];
    if (!first) return;
    onChange([
      ...tiles,
      { id: tileId(first.code, tiles), occasionCode: first.code, label: '', imageUrl: '' },
    ]);
  };

  return (
    <section className={styles.panel} aria-labelledby="settings-occasion-heading">
      <div className={styles.panelHeader}>
        <div>
          <h2 id="settings-occasion-heading" className={styles.panelTitle}>
            CMS trang chủ — Ô dịp mặc
          </h2>
          <p className={styles.panelText}>
            Các ô “Mặc cho dịp nào?” dưới banner, mỗi ô dẫn tới trang tìm kiếm theo dịp. Chỉ chọn
            được dịp đang bật, mỗi dịp một ô, tối đa {MAX_OCCASION_TILES} ô.
          </p>
        </div>
        <button type="button" className={styles.secondary} onClick={add} disabled={!canAdd}>
          + Thêm ô dịp
        </button>
      </div>

      {occasionsFailed && (
        <p className={styles.hint} role="alert">
          Không tải được danh sách dịp đang bật: vẫn sửa được nhãn, ảnh và thứ tự của các ô hiện có.
        </p>
      )}
      {tiles.length === 0 && (
        <p className={styles.hint}>Chưa có ô dịp nào; khối dịp mặc trên trang chủ sẽ trống.</p>
      )}

      <div className={styles.blockList}>
        {tiles.map((tile, index) => {
          const name = nameOf(tile.occasionCode);
          const inactive = Boolean(occasions) && !name;
          const title = tile.label.trim() || name || tile.occasionCode;
          return (
            <div key={tile.id} className={styles.blockCard}>
              <div className={styles.blockHeader}>
                <div className={styles.blockTitleGroup}>
                  <span className={styles.blockBadge}>Ô #{index + 1}</span>
                  <span>{title}</span>
                </div>
                <div className={styles.blockControls}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={disabled || index === 0}
                    onClick={() => move(index, -1)}
                    aria-label={`Đưa ô ${title} lên trên`}
                  >
                    ↑ Lên
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={disabled || index === tiles.length - 1}
                    onClick={() => move(index, 1)}
                    aria-label={`Đưa ô ${title} xuống dưới`}
                  >
                    ↓ Xuống
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={disabled}
                    onClick={() => onChange(tiles.filter((_, i) => i !== index))}
                    aria-label={`Bỏ ô ${title}`}
                  >
                    Bỏ
                  </button>
                </div>
              </div>

              <div className={styles.gridTwo}>
                <label className={styles.field}>
                  <span>Dịp mặc</span>
                  <select
                    value={tile.occasionCode}
                    disabled={disabled}
                    onChange={(e) => update(index, { occasionCode: e.target.value })}
                  >
                    {!name && <option value={tile.occasionCode}>{tile.occasionCode}</option>}
                    {(occasions ?? []).map((occasion) => (
                      <option
                        key={occasion.code}
                        value={occasion.code}
                        disabled={tiles.some(
                          (other, i) => i !== index && other.occasionCode === occasion.code,
                        )}
                      >
                        {occasion.name}
                      </option>
                    ))}
                  </select>
                  {inactive && (
                    <span className={styles.warningText}>
                      Dịp này đang tắt nên máy chủ sẽ từ chối khi lưu. Chọn dịp khác hoặc bỏ ô.
                    </span>
                  )}
                </label>

                <label className={styles.field}>
                  <span>Nhãn trên ô (tùy chọn)</span>
                  <input
                    type="text"
                    maxLength={OCCASION_TILE_LABEL_MAX}
                    placeholder={name ?? 'Tên dịp'}
                    value={tile.label}
                    disabled={disabled}
                    onChange={(e) => update(index, { label: e.target.value })}
                  />
                  <span className={styles.hint}>Để trống thì dùng tên dịp.</span>
                </label>

                <div className={styles.fieldFull}>
                  <label className={styles.field}>
                    <span>Ảnh ô (URL, tùy chọn)</span>
                    <input
                      type="text"
                      maxLength={OCCASION_TILE_URL_MAX}
                      placeholder="https://… hoặc /images/…"
                      value={tile.imageUrl}
                      disabled={disabled}
                      onChange={(e) => update(index, { imageUrl: e.target.value })}
                    />
                  </label>
                  <div className={styles.tileImageRow}>
                    {tile.imageUrl.trim() && isSafeSettingUrl(tile.imageUrl) && (
                      <img
                        className={styles.tilePreview}
                        src={tile.imageUrl.trim()}
                        alt={`Ảnh đang chọn cho ô ${title}`}
                        width={64}
                        height={64}
                        decoding="async"
                      />
                    )}
                    {loadLibrary && libraryKey && (
                      <button
                        type="button"
                        className={styles.smallButton}
                        disabled={disabled}
                        aria-expanded={pickingId === tile.id}
                        onClick={() => setPickingId(pickingId === tile.id ? null : tile.id)}
                      >
                        Chọn từ thư viện ảnh
                      </button>
                    )}
                    {tile.imageUrl && (
                      <button
                        type="button"
                        className={styles.smallButton}
                        disabled={disabled}
                        onClick={() => update(index, { imageUrl: '' })}
                      >
                        Bỏ ảnh
                      </button>
                    )}
                  </div>
                  <span className={styles.hint}>
                    Chọn ảnh có sẵn trên kho hoặc dán URL. Để trống thì trang chủ tự lấy ảnh món bán
                    chạy của dịp này.
                  </span>
                </div>
                {pickingId === tile.id && loadLibrary && libraryKey && (
                  <MediaLibraryPicker
                    load={loadLibrary}
                    queryKeyBase={libraryKey}
                    selectedUrl={tile.imageUrl}
                    onPick={(url) => {
                      update(index, { imageUrl: url });
                      setPickingId(null);
                    }}
                    onClose={() => setPickingId(null)}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
