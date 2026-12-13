import rules from '../../curation/rules.json' with { type: 'json' };
import { compare, familyFor, words } from './attributes.ts';

interface SourceColor {
  code: string;
  name: string;
  hex: string | null;
}

const { colorPresentation } = rules;
const aliases: Record<string, string> = colorPresentation.aliases;
const backgrounds: Record<string, string> = colorPresentation.backgroundHex;
const baseHex: Record<string, string> = colorPresentation.baseHex;
const overrides: Record<string, string> = colorPresentation.sourceHexOverrides;
const tones = (colorPresentation.tones as [string, number][]).map(
  ([pattern, weight]) => [new RegExp(pattern, 'u'), weight] as const,
);

function mixTone(hex: string, weight: number): string {
  const target = weight < 0 ? 0 : 255;
  const parts = hex.slice(1).match(/.{2}/g)!;
  return (
    '#' +
    parts
      .map((part) => {
        const channel = Number.parseInt(part, 16);
        return Math.round(channel + (target - channel) * Math.abs(weight))
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
      .toUpperCase()
  );
}

function colorPresentationOf(color: SourceColor) {
  const lower = color.name
    .toLocaleLowerCase('vi')
    .replace(/^màu\s+/u, '')
    .replaceAll('hoạ', 'họa');
  const label = lower.match(/\p{L}[\p{L}\p{M}]*/gu)?.join(' ');
  if (!label) throw new Error('Thiếu tên màu: ' + color.code);
  const name = aliases[words(label)] ?? label[0]!.toLocaleUpperCase('vi') + label.slice(1);
  const key = words(name);
  const family = familyFor(name);
  const backgroundName = key
    .replace(/^(?:ke soc|ke|soc|hoa tiet|phoi mau)\s+/u, '')
    .replace(/\s+(?:ke|phoi)(?:\s.*)?$/u, '');
  const background = backgrounds[backgroundName] ?? baseHex[family]!;
  const tone = tones.find(([pattern]) => pattern.test(backgroundName))?.[1];
  const patterned = /\b(?:ke|soc|hoa tiet|phoi)\b/u.test(key);
  const hex =
    tone !== undefined
      ? mixTone(background, tone)
      : (overrides[color.code] ??
        (patterned ? background : (backgrounds[backgroundName] ?? color.hex ?? background)));
  return { code: color.code, name, hex, family };
}

/**
 * Color.code is shared across products. Only colors that appear together must have different
 * labels and swatches, so reuse the same assignment for a given code everywhere.
 */
export function curateColorPalette(groups: readonly (readonly SourceColor[])[]) {
  const sources = new Map<string, SourceColor>();
  const neighbors = new Map<string, Set<string>>();
  for (const group of groups) {
    for (const source of group) {
      const previous = sources.get(source.code);
      if (previous && (previous.name !== source.name || previous.hex !== source.hex)) {
        throw new Error('Màu nguồn không nhất quán: ' + source.code);
      }
      sources.set(source.code, source);
      const adjacent = neighbors.get(source.code) ?? new Set<string>();
      for (const other of group) if (other.code !== source.code) adjacent.add(other.code);
      neighbors.set(source.code, adjacent);
    }
  }

  const ordered = [...sources.values()].sort(
    (a, b) => Number(/\d/u.test(a.name)) - Number(/\d/u.test(b.name)) || compare(a.code, b.code),
  );
  const preferred = new Map(ordered.map((source) => [source.code, colorPresentationOf(source)]));
  const palette = new Map<string, ReturnType<typeof colorPresentationOf>>();
  for (const [code, color] of preferred) {
    const adjacent = [...neighbors.get(code)!];
    const takenNames = new Set(adjacent.flatMap((other) => palette.get(other)?.name ?? []));
    let name = color.name;
    for (let ordinal = 2; takenNames.has(name); ordinal += 1) name = color.name + ' ' + ordinal;

    const takenHex = new Set(adjacent.flatMap((other) => palette.get(other)?.hex ?? []));
    let hex = color.hex;
    if (takenHex.has(hex)) {
      // Keep the preferred swatches of colors yet to be assigned before looking for close tones.
      const reserved = new Set(adjacent.map((other) => preferred.get(other)!.hex));
      const available = colorPresentation.collisionTones
        .map((weight) => mixTone(color.hex, weight))
        .find((candidate) => !takenHex.has(candidate) && !reserved.has(candidate));
      if (!available) throw new Error('Thiếu mã hex khác biệt cho màu: ' + code);
      hex = available;
    }
    palette.set(code, { ...color, name, hex });
  }
  return palette;
}
