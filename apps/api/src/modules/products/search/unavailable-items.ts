import { ascii, hasAccent, lower } from './normalize-vi.js';

/**
 * Loai mat hang thoi trang ma catalog co the chua ban (UC-03.2/AC15, ADR-223). Chi la tu vung:
 * mot loai chi bi coi la "chua ban" khi khong san pham nao dang ban co cum do trong van ban tim
 * kiem, nen shop nhap them vay hay giay thi tu het bi chan, khong phai sua danh sach nay.
 */
interface ItemType {
  phrases: string[];
  /** Cum mot tu ma ban khong dau trung tu khac nghia ("dép" va "đẹp" deu thanh "dep"). */
  accentOnly?: string[];
  /** Tu dung ngay sau lam cum doi nghia: "áo dài tay" la ao tay dai, khong phai ao dai. */
  notBefore?: string[];
}

const ITEM_TYPES: readonly ItemType[] = [
  { phrases: ['túi xách', 'túi đeo', 'túi', 'balo', 'ba lô', 'cặp sách'] },
  { phrases: ['ví da', 'ví cầm tay', 'ví'], accentOnly: ['ví'] },
  { phrases: ['giày thể thao', 'giày', 'giầy', 'sneaker', 'sneakers'] },
  { phrases: ['dép', 'sandal', 'guốc'], accentOnly: ['dép'] },
  { phrases: ['chân váy', 'váy liền', 'váy'] },
  { phrases: ['đầm'], accentOnly: ['đầm'] },
  { phrases: ['áo dài'], notBefore: ['tay'] },
  { phrases: ['vest', 'com lê', 'comple', 'blazer'] },
  { phrases: ['đồ bơi', 'áo tắm', 'bikini'] },
  { phrases: ['đồng hồ'] },
  { phrases: ['kính mắt', 'kính râm', 'mắt kính'] },
  {
    phrases: ['trang sức', 'nhẫn', 'vòng tay', 'dây chuyền', 'khuyên tai', 'bông tai'],
    accentOnly: ['nhẫn'],
  },
  { phrases: ['nước hoa'] },
  { phrases: ['cà vạt', 'caravat'] },
];

interface Phrase {
  text: string;
  low: string[];
  asc: string[];
  accentOnly: boolean;
  notBefore: string[];
}

const PHRASES: readonly Phrase[] = ITEM_TYPES.flatMap((type) =>
  type.phrases.map((text) => ({
    text,
    low: text.split(' ').map(lower),
    asc: text.split(' ').map(ascii),
    accentOnly: (type.accentOnly ?? []).includes(text),
    notBefore: type.notBefore ?? [],
  })),
).sort((a, b) => b.low.length - a.low.length);

/** Cum loai hang trong danh sach tren; bo sua go sai dung de khong sua "váy" thanh tu khac. */
export const UNAVAILABLE_PHRASES: readonly string[] = PHRASES.map((p) => p.text);

/** San pham "la" gi: ten va danh muc. Khong xet mo ta, vi mo ta hay viet "phoi cung giay". */
interface Searchable {
  name: string;
  catName: string;
  rootName: string;
}

const padded = (text: string, fold: (s: string) => string): string =>
  ` ${fold(text.normalize('NFC')).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;

/**
 * Cum loai hang trong cau hoi ma khong san pham nao co: tra theo cach khach go, dung thu tu trong
 * cau, khong lap. Go co dau so ban co dau; go khong dau so ban khong dau. Ten hay danh muc cua san
 * pham chi can chua mot trong hai ban la coi nhu co ban, de khong chan nham hang dang co.
 */
export function unavailableItems(
  q: string,
  products: readonly Searchable[],
  /**
   * Hoi san pham nao co cum nay trong ten hay danh muc (ban co dau, ban khong dau). Engine hoi chi muc
   * (ADR-242); vang mat thi quet ten va danh muc cua ca danh sach nhu truoc.
   */
  sold?: (low: string, asc: string) => boolean,
): string[] {
  const words = lower(q.normalize('NFC'))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const asc = words.map(ascii);
  const found: string[] = [];
  let haystacks: Array<{ low: string; asc: string }> | undefined;
  for (let i = 0; i < words.length;) {
    const hit = PHRASES.find((p) => {
      const window = words.slice(i, i + p.low.length);
      if (window.length < p.low.length) return false;
      if (p.notBefore.includes(asc[i + p.low.length] ?? '')) return false;
      const typedWithAccent = window.some((w) => hasAccent(w));
      if (typedWithAccent) return window.every((w, k) => w === p.low[k]);
      return !p.accentOnly && window.every((w, k) => asc[i + k] === p.asc[k]);
    });
    if (!hit) {
      i += 1;
      continue;
    }
    const typed = words.slice(i, i + hit.low.length).join(' ');
    const lowPhrase = hit.low.join(' ');
    const ascPhrase = hit.asc.join(' ');
    let isSold: boolean;
    if (sold) isSold = sold(lowPhrase, ascPhrase);
    else {
      haystacks ??= products.map((p) => {
        const text = `${p.name} ${p.catName} ${p.rootName}`;
        return { low: padded(text, lower), asc: padded(text, ascii) };
      });
      isSold = haystacks.some(
        (h) => h.low.includes(` ${lowPhrase} `) || h.asc.includes(` ${ascPhrase} `),
      );
    }
    if (!isSold && !found.includes(typed)) found.push(typed);
    i += hit.low.length;
  }
  return found;
}
