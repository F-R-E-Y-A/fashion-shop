import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type { GhnCarrierGateway, GhnPlace } from './ghn.carrier.js';

/** Danh muc GHN v3 da tai ve: tinh, va moi phuong/xa kem parent_id la _id cua tinh. */
export interface GhnCatalog {
  provinces: GhnPlace[];
  wards: GhnPlace[];
}

export interface SyncCommune {
  id: string;
  code: string;
  name: string;
  provinceName: string;
}

/** Hieu chinh tay theo ma xa noi bo. Ma quan va ma phuong cu chi de doi chieu API cu, di cung nhau. */
export interface GhnAreaOverride {
  provinceId: number;
  wardId: number;
  districtId?: number;
  legacyWardCode?: string;
}

/** `null` = bo hieu chinh tay da luu, xa do quay ve khop ten. */
export type GhnAreaOverrides = Record<string, GhnAreaOverride | null>;

export interface ManualMapping {
  areaId: string;
  provinceId: number;
  wardId: number;
  districtId: number | null;
  legacyWardCode: string | null;
}

export type GhnMatchedBy = 'name' | 'short_name' | 'manual';

export interface PlannedMapping {
  areaId: string;
  code: string;
  name: string;
  provinceId: number;
  provinceName: string;
  wardId: number;
  wardName: string;
  districtId: number | null;
  legacyWardCode: string | null;
  matchedBy: GhnMatchedBy;
}

export type GhnUnmatchedReason =
  | 'province_not_found'
  | 'province_ambiguous'
  | 'ward_not_found'
  | 'ward_ambiguous'
  /** Hai xa noi bo cung khop mot phuong GHN: khong doan xa nao dung. */
  | 'ward_duplicate'
  /** Phuong GHN da thuoc mot hieu chinh tay cua xa khac. */
  | 'ward_taken'
  /** Hieu chinh tay tro toi muc GHN da ngung hoac doi tinh: bi bo, xa quay ve khop ten. */
  | 'manual_stale';

export interface UnmatchedCommune {
  code: string;
  name: string;
  province: string;
  reason: GhnUnmatchedReason;
  ghnWardId?: number;
}

export interface GhnAreaPlan {
  total: number;
  mappings: PlannedMapping[];
  unmatched: UnmatchedCommune[];
  /** Bao rieng: xa trong day van co the da khop ten lai o `mappings`. */
  staleManual: UnmatchedCommune[];
}

// Hai kieu dat dau ("hoà"/"hòa", "thuỷ"/"thủy") la mot ten: dua ve mot kieu truoc khi so.
const TONE_SHIFT: Record<string, string> = {
  oà: 'òa',
  oá: 'óa',
  oả: 'ỏa',
  oã: 'õa',
  oạ: 'ọa',
  oè: 'òe',
  oé: 'óe',
  oẻ: 'ỏe',
  oẽ: 'õe',
  oẹ: 'ọe',
  uỳ: 'ùy',
  uý: 'úy',
  uỷ: 'ủy',
  uỹ: 'ũy',
  uỵ: 'ụy',
};
const TONE_SHIFT_RE = new RegExp(`(?:${Object.keys(TONE_SHIFT).join('|')})(?!\\p{L})`, 'gu');
const ADMIN_PREFIX_RE =
  /^(?:(?:thành phố|tỉnh|thủ đô|phường|xã|thị trấn|đặc khu)\s+|tp\.\s*|tp\s+)/u;

export function ghnNameKey(value: string): string {
  return value
    .normalize('NFC')
    .toLocaleLowerCase('vi')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(TONE_SHIFT_RE, (tone) => TONE_SHIFT[tone] ?? tone);
}

const shortNameKey = (value: string) => ghnNameKey(value).replace(ADMIN_PREFIX_RE, '');

interface IndexedPlace {
  place: GhnPlace;
  keys: Record<'name' | 'short_name', Set<string>>;
}

function indexPlaces(places: GhnPlace[]): IndexedPlace[] {
  return places.map((place) => {
    const names = [place.name, ...(place.extension_names ?? [])].filter(
      (name): name is string => typeof name === 'string',
    );
    return {
      place,
      keys: { name: new Set(names.map(ghnNameKey)), short_name: new Set(names.map(shortNameKey)) },
    };
  });
}

type Lookup =
  { place: GhnPlace; by: 'name' | 'short_name' } | { reason: 'not_found' | 'ambiguous' };

/** Khop ten day du truoc, roi moi bo tien to; chi nhan khi dung MOT muc. */
function findUnique(name: string, places: IndexedPlace[]): Lookup {
  for (const by of ['name', 'short_name'] as const) {
    const target = by === 'name' ? ghnNameKey(name) : shortNameKey(name);
    const hits = places.filter((entry) => entry.keys[by].has(target));
    if (hits.length === 1) return { place: hits[0]!.place, by };
    // Bo tien to chi lam rong tap ung vien, nen da mo ho o vong dau thi vong sau cung mo ho.
    if (hits.length > 1) return { reason: 'ambiguous' };
  }
  return { reason: 'not_found' };
}

/**
 * Lap bang anh xa tu danh muc GHN, khong dong DB. Uu tien: tep hieu chinh, roi hieu chinh tay da
 * luu, roi khop ten. Hieu chinh sai thi nem loi de khong ghi gi; xa khong khop duy nhat thi bao.
 */
export function planGhnAreaMappings(input: {
  communes: SyncCommune[];
  catalog: GhnCatalog;
  manual: ManualMapping[];
  overrides?: GhnAreaOverrides;
}): GhnAreaPlan {
  const provinces = input.catalog.provinces.filter((p) => p.status === 1);
  const wards = input.catalog.wards.filter((w) => w.status === 1);
  // Danh muc rong ma van ghi thi xoa sach anh xa cu.
  if (!provinces.length || !wards.length) {
    throw new Error('Danh muc GHN khong co muc dang hoat dong: dung, khong ghi de anh xa cu');
  }
  const provinceById = new Map(provinces.map((p) => [p._id, p]));
  const wardById = new Map(wards.map((w) => [w._id, w]));
  const wardsByProvince = new Map<number, GhnPlace[]>();
  for (const ward of wards) {
    if (ward.parent_id === undefined) continue;
    wardsByProvince.set(ward.parent_id, [...(wardsByProvince.get(ward.parent_id) ?? []), ward]);
  }
  const provinceIndex = indexPlaces(provinces);
  const wardIndex = new Map([...wardsByProvince].map(([id, list]) => [id, indexPlaces(list)]));
  const communeByCode = new Map(input.communes.map((c) => [c.code, c]));
  const communeById = new Map(input.communes.map((c) => [c.id, c]));
  const validPair = (provinceId: number, wardId: number) =>
    provinceById.has(provinceId) && wardById.get(wardId)?.parent_id === provinceId;

  // Hang tay cua xa da ngung giao bi bo cung xa do (communeById chi chua xa giao duoc).
  const manualByArea = new Map(
    input.manual.filter((m) => communeById.has(m.areaId)).map((m) => [m.areaId, m]),
  );
  for (const [code, override] of Object.entries(input.overrides ?? {})) {
    const commune = communeByCode.get(code);
    if (!commune) throw new Error(`Ma xa noi bo khong ton tai hoac da ngung giao: ${code}`);
    if (override === null) {
      manualByArea.delete(commune.id);
      continue;
    }
    if (!validPair(override.provinceId, override.wardId)) {
      throw new Error(
        `Hieu chinh cho xa ${code}: tinh ${override.provinceId} / phuong ${override.wardId} khong co hoac da ngung tren GHN`,
      );
    }
    manualByArea.set(commune.id, {
      areaId: commune.id,
      provinceId: override.provinceId,
      wardId: override.wardId,
      districtId: override.districtId ?? null,
      legacyWardCode: override.legacyWardCode ?? null,
    });
  }

  const mappings: PlannedMapping[] = [];
  const unmatched: UnmatchedCommune[] = [];
  const staleManual: UnmatchedCommune[] = [];
  const ref = (c: SyncCommune) => ({ code: c.code, name: c.name, province: c.provinceName });
  const toRow = (c: SyncCommune, province: GhnPlace, ward: GhnPlace, by: GhnMatchedBy) => ({
    areaId: c.id,
    code: c.code,
    name: c.name,
    provinceId: province._id,
    provinceName: province.name,
    wardId: ward._id,
    wardName: ward.name,
    districtId: null,
    legacyWardCode: null,
    matchedBy: by,
  });

  const manualOwner = new Map<number, string>();
  for (const manual of manualByArea.values()) {
    const commune = communeById.get(manual.areaId)!;
    // Bo hang tay het hieu luc va cho xa khop ten lai: lan chay sau cho cung ket qua, khong
    // phai luc thi "chua khop", luc thi tu khop.
    if (!validPair(manual.provinceId, manual.wardId)) {
      staleManual.push({ ...ref(commune), reason: 'manual_stale', ghnWardId: manual.wardId });
      manualByArea.delete(manual.areaId);
      continue;
    }
    const owner = manualOwner.get(manual.wardId);
    if (owner) {
      throw new Error(
        `Xa ${owner} va ${commune.code} cung hieu chinh ve phuong GHN ${manual.wardId}: them "<ma xa sai>": null vao tep hieu chinh`,
      );
    }
    manualOwner.set(manual.wardId, commune.code);
    mappings.push({
      ...toRow(
        commune,
        provinceById.get(manual.provinceId)!,
        wardById.get(manual.wardId)!,
        'manual',
      ),
      districtId: manual.districtId,
      legacyWardCode: manual.legacyWardCode,
    });
  }

  const autoByWard = new Map<number, PlannedMapping[]>();
  for (const commune of input.communes) {
    if (manualByArea.has(commune.id)) continue;
    const province = findUnique(commune.provinceName, provinceIndex);
    if (!('place' in province)) {
      unmatched.push({ ...ref(commune), reason: `province_${province.reason}` });
      continue;
    }
    const ward = findUnique(commune.name, wardIndex.get(province.place._id) ?? []);
    if (!('place' in ward)) {
      unmatched.push({ ...ref(commune), reason: `ward_${ward.reason}` });
      continue;
    }
    if (manualOwner.has(ward.place._id)) {
      unmatched.push({ ...ref(commune), reason: 'ward_taken', ghnWardId: ward.place._id });
      continue;
    }
    const row = toRow(commune, province.place, ward.place, ward.by);
    autoByWard.set(row.wardId, [...(autoByWard.get(row.wardId) ?? []), row]);
  }
  for (const group of autoByWard.values()) {
    if (group.length === 1) mappings.push(group[0]!);
    else {
      for (const row of group) {
        const commune = communeById.get(row.areaId)!;
        unmatched.push({ ...ref(commune), reason: 'ward_duplicate', ghnWardId: row.wardId });
      }
    }
  }

  const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code);
  return {
    total: input.communes.length,
    mappings: mappings.sort(byCode),
    unmatched: unmatched.sort(byCode),
    staleManual: staleManual.sort(byCode),
  };
}

/** Tai danh muc tu GHN, tuan tu tung tinh de khong ban 34 yeu cau cung luc. */
export async function fetchGhnCatalog(
  gateway: Pick<GhnCarrierGateway, 'listPlaces'>,
): Promise<GhnCatalog> {
  const provinces = await gateway.listPlaces();
  const wards: GhnPlace[] = [];
  for (const province of provinces) {
    const list = await gateway.listPlaces(province._id);
    wards.push(...list.filter((ward) => ward.parent_id === province._id));
  }
  return { provinces, wards };
}

// Cung dieu kien voi deliverableCommuneWhere (users/administrative-areas.service.ts): chi xa giao duoc.
async function loadCommunes(db: Prisma.TransactionClient): Promise<SyncCommune[]> {
  const rows = await db.administrativeArea.findMany({
    where: {
      level: 'COMMUNE',
      isActive: true,
      parent: { is: { level: 'PROVINCE', isActive: true } },
    },
    select: { id: true, code: true, name: true, parent: { select: { name: true } } },
    orderBy: { code: 'asc' },
  });
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, provinceName: r.parent!.name }));
}

/**
 * Dong bo bang anh xa cho mot nguon (host GHN). Chay lai bao nhieu lan cung ra cung bang: xoa hang
 * cua nguon roi ghi lai trong MOT giao dich, hang hieu chinh tay doc lai ngay trong khoa nen song qua.
 */
export async function syncGhnAreas(input: {
  prisma: PrismaClient;
  source: string;
  catalog: GhnCatalog;
  overrides?: GhnAreaOverrides;
  dryRun?: boolean;
}): Promise<GhnAreaPlan> {
  return input.prisma.$transaction(
    async (tx) => {
      // Khoa theo nguon: hai lan dong bo cung luc khong xoa hieu chinh tay cua nhau.
      const lockKey = `ghn-area-sync:${input.source}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      const manual = await tx.ghnAreaMapping.findMany({
        where: { source: input.source, manual: true },
        select: {
          areaId: true,
          provinceId: true,
          wardId: true,
          districtId: true,
          legacyWardCode: true,
        },
      });
      const plan = planGhnAreaMappings({
        communes: await loadCommunes(tx),
        catalog: input.catalog,
        manual,
        overrides: input.overrides,
      });
      if (input.dryRun) return plan;
      await tx.ghnAreaMapping.deleteMany({ where: { source: input.source } });
      await tx.ghnAreaMapping.createMany({
        data: plan.mappings.map((m) => ({
          areaId: m.areaId,
          source: input.source,
          provinceId: m.provinceId,
          provinceName: m.provinceName,
          wardId: m.wardId,
          wardName: m.wardName,
          districtId: m.districtId,
          legacyWardCode: m.legacyWardCode,
          manual: m.matchedBy === 'manual',
        })),
      });
      return plan;
    },
    // 3321 xa ghi mot lan: mac dinh 5 giay cua Prisma qua sat.
    { maxWait: 10_000, timeout: 60_000 },
  );
}
