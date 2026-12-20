import { ascii, lower } from './normalize-vi.js';

/**
 * Nhan mot chu co phai am tiet tieng Viet viet dung chinh ta khong. Day la ngu phap am tiet (phu am
 * dau + van + luat dat dau), mot tap dong cua tieng Viet, khong phai tu dien hang hoa. Bo sua go sai
 * dung no de tach chu go sai ("khaoc", "jen", "thăt": khong the la am tiet) khoi tu that ma cua hang
 * khong co ("tiệc", "sọt", "trẻ"): loai sau khong duoc sua thanh tu khac (ADR-230).
 */
const ONSET = 'ngh|ng|nh|gh|gi|kh|ph|th|tr|ch|[bcdghklmnpqrstvx]';
// Van da bo dau; van di sau "qu" viet nhu q + u...
const RIMES = [
  'a ac ach ai am an ang anh ao ap at au ay',
  'e ec ech em en eng enh eo ep et eu',
  'i ia ich iec iem ien ieng iep iet ieu im in inh ip it iu',
  'o oa oac oach oai oam oan oang oanh oao oap oat oay oc oe oen oeo oet oi om on ong ooc oong op ot',
  'u ua uac uach uai uam uan uang uanh uao uap uat uau uay uc ue uech uen uenh ueo uet ui uit um un',
  'ung uo uoc uoi uom uon uong uop uot uou up ut uu uy uya uych uyen uyet uynh uyt uyu',
  'y yem yen yet yeu',
]
  .join(' ')
  .split(' ');
const SYLLABLE = new RegExp(`^(?:${ONSET})?(?:${RIMES.join('|')})$`);
const VOWEL = /[aeiouy]/;
const TONE = /[̣̀́̃̉]/;
const QUALITY = /[̛̂̆]/;
const SHARP_OR_HEAVY = /[̣́]/;
/** Hai nguyen am nay co hai cach dat dau deu duoc chap nhan ("hoà" va "hòa"). */
const EITHER = new Set(['oa', 'oe', 'uy']);

interface Letter {
  base: string;
  quality: boolean;
  tone: string;
}

/** Dau thanh phai nam tren nguyen am chinh cua van ("áo" dung, "aó" sai). */
function toneWellPlaced(letters: Letter[], asc: string): boolean {
  const onset =
    asc.startsWith('qu') && asc.length > 2
      ? 2
      : /^gi[aeouy]/.test(asc)
        ? 2
        : Math.max(0, asc.search(VOWEL));
  const rime = letters.slice(onset);
  const nucleus = rime.filter((l) => VOWEL.test(l.base));
  if (letters.some((l, i) => l.tone && (i < onset || !VOWEL.test(l.base)))) return false;
  const toned = nucleus.findIndex((l) => l.tone);
  if (toned < 0) return true;
  const marked = nucleus.flatMap((l, i) => (l.quality ? [i] : []));
  if (marked.length) return toned === marked[marked.length - 1];
  if (nucleus.length === 1) return true;
  if (rime.length > nucleus.length) return toned === nucleus.length - 1;
  if (nucleus.length === 3) return toned === 1;
  return toned === 0 || (toned === 1 && EITHER.has(nucleus.map((l) => l.base).join('')));
}

/**
 * Chu khong dau: dung khi tach duoc thanh phu am dau + van. Chu co dau: them ba luat la toi da mot
 * dau thanh, dau nam dung nguyen am, va van ket thuc bang c, ch, p, t chi mang dau sac hoac nang
 * ("thắt" dung, "thăt" sai).
 */
export function isVietnameseSyllable(word: string): boolean {
  const low = lower(word);
  const asc = ascii(low);
  if (!SYLLABLE.test(asc)) return false;
  if (low === asc) return true;
  const letters: Letter[] = [];
  for (const ch of low.normalize('NFD')) {
    const last = letters[letters.length - 1];
    if (!/\p{M}/u.test(ch)) letters.push({ base: ch === 'đ' ? 'd' : ch, quality: false, tone: '' });
    else if (!last) return false;
    else if (QUALITY.test(ch)) last.quality = true;
    else if (!TONE.test(ch) || last.tone) return false;
    else last.tone = ch;
  }
  const tones = letters.filter((l) => l.tone);
  if (tones.length > 1 || letters.length !== asc.length) return false;
  if (/(?:c|ch|p|t)$/.test(asc) && !(tones.length === 1 && SHARP_OR_HEAVY.test(tones[0].tone))) {
    return false;
  }
  return toneWellPlaced(letters, asc);
}
