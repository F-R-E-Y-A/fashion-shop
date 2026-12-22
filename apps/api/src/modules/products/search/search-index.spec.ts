import { describe, expect, it } from 'vitest';

import { bm25, BM25F_DEFAULTS, type Bm25fParams, fieldTf, idf } from './bm25f.js';
import { type IndexDoc, InvertedIndex } from './search-index.js';

const doc = (id: string, name: string, description = '', category = 'Áo thun Áo'): IndexDoc => ({
  id,
  fields: { name, category, attrs: '', description },
});

const P: Bm25fParams = BM25F_DEFAULTS;

function indexOf(...docs: IndexDoc[]): InvertedIndex {
  const index = new InvertedIndex();
  index.sync(docs);
  return index;
}

const ids = (scores: ReadonlyMap<string, number>): string[] =>
  [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);

describe('ADR-245 BM25F: cong thuc', () => {
  it('idf giam khi tu pho bien hon va khong am', () => {
    expect(idf(100, 1)).toBeGreaterThan(idf(100, 10));
    expect(idf(100, 100)).toBeGreaterThan(0);
  });

  it('bao hoa: lan xuat hien thu hai cong it hon lan dau', () => {
    const one = bm25(1, 1, 1.2);
    const two = bm25(2, 1, 1.2);
    expect(two - one).toBeLessThan(one);
    expect(bm25(1000, 1, 1.2)).toBeLessThan(1);
  });

  it('chuan hoa do dai: cung tf, truong dai hon duoc it diem hon', () => {
    const avg = [4, 2, 2, 20];
    const short = fieldTf([0, 0, 0, 1], [4, 2, 2, 10], avg, P);
    const long = fieldTf([0, 0, 0, 1], [4, 2, 2, 60], avg, P);
    expect(short).toBeGreaterThan(long);
  });
});

describe('ADR-245 chi muc nguoc: khop tu', () => {
  const index = indexOf(
    doc('a', 'Quần jeans nữ ống rộng'),
    doc('b', 'Áo sơ mi nữ tay dài', 'phối quần jeans rất hợp'),
    doc('c', 'Áo thun nam', 'mắt chim thoáng'),
  );

  it('UC-03.2/BR2 tu mot chu khop dau tu: "jean" ra ca "jeans"', () => {
    expect(ids(index.scoreTerms(['jean'], P))).toEqual(['a', 'b']);
  });

  it('UC-03.2 tu trong ten diem cao hon tu trong mo ta', () => {
    const s = index.scoreTerms(['jeans'], P);
    expect(s.get('a')!).toBeGreaterThan(s.get('b')!);
  });

  it('UC-03.2/BR2 co dau so ban co dau, khong dau so ban khong dau', () => {
    expect(ids(index.scoreTerms(['mắt'], P))).toEqual(['c']);
    expect(index.scoreTerms(['mát'], P).size).toBe(0);
    expect(ids(index.scoreTerms(['mat'], P))).toEqual(['c']);
  });

  it('cum nhieu chu phai lien nhau, chu dau la tu tron ven', () => {
    expect(ids(index.scoreTerms(['sơ mi'], P))).toEqual(['b']);
    expect(index.scoreTerms(['mi sơ'], P).size).toBe(0);
    expect(ids(index.scoreTerms(['tay dai'], P))).toEqual(['b']);
  });

  it('UC-03.2/BR2 go sai mot chu chi tinh cho san pham khong khop dung, diem thap hon', () => {
    const typo = indexOf(doc('dung', 'Áo Polo Nữ'), doc('sai', 'Áo Pollo Nữ'));
    const s = typo.scoreTerms(['polo'], P);
    expect(ids(s)).toEqual(['dung', 'sai']);
    // Tu co dau, tu ngan hon 4 chu thi khong so gan dung.
    expect(typo.scoreTerms(['pôlo'], P).size).toBe(0);
    expect(indexOf(doc('x', 'Áo len')).scoreTerms(['lem'], P).size).toBe(0);
  });

  it('UC-03.2/AC21 tu go sai hiem khong vuot san pham khop dung tu pho bien', () => {
    const many = ['Nữ', 'Nam', 'Cổ Bẻ', 'Tay Ngắn', 'Phối Nẹp'].map((x, i) =>
      doc(`dung-${i}`, `Áo Polo ${x}`),
    );
    const typo = indexOf(...many, doc('sai', 'Áo Pollo Trẻ Em'), doc('khac', 'Quần Jeans'));
    const order = ids(typo.scoreTerms(['polo'], P));
    expect(order).toHaveLength(6);
    expect(order.at(-1)).toBe('sai');
  });

  it('UC-03.2/AC21 khop dung chi trong mo ta rat dai van dung truoc khop go sai trong ten', () => {
    const long = `vải mềm ${'thoáng mát dễ phối đồ '.repeat(30)} hợp mặc cùng polo`;
    const typo = indexOf(
      doc('mo-ta', 'Áo Thun Nữ', long),
      doc('sai', 'Áo Pollo Nữ'),
      doc('khac', 'Quần Short Nam', 'vải kaki'),
    );
    const s = typo.scoreTerms(['polo'], P);
    expect(ids(s)).toEqual(['mo-ta', 'sai']);
  });
});

describe('ADR-245 nhom tu dong nghia', () => {
  const index = indexOf(
    doc('jeans-coolmax', 'Quần jeans nam vải coolmax'),
    doc('polo-tt', 'Polo thể thao nam'),
    doc('short-tt', 'Short thể thao nam'),
    doc('ao-thun', 'Áo thun nam'),
  );

  it('ca nhom chung mot idf: tu mo rong hiem khong lan at tu chinh cua nhom', () => {
    const s = index.scoreTerms(['thể thao', 'coolmax'], P);
    expect(s.size).toBe(3);
    expect(s.get('polo-tt')!).toBeGreaterThanOrEqual(s.get('jeans-coolmax')!);
    // Mot tu le thi "coolmax" hiem hon "thể thao" nen diem cao hon.
    expect(index.scoreTerms(['coolmax'], P).get('jeans-coolmax')!).toBeGreaterThan(
      index.scoreTerms(['thể thao'], P).get('polo-tt')!,
    );
  });

  it('nhan gan cho san pham la mot truong ao: co nhan thi khop va cong diem', () => {
    const tagged = { ids: new Set(['ao-thun', 'polo-tt']), tf: 1 };
    const s = index.scoreTerms(['thể thao'], P, tagged);
    expect([...s.keys()].sort()).toEqual(['ao-thun', 'polo-tt', 'short-tt']);
    expect(s.get('polo-tt')!).toBeGreaterThan(s.get('short-tt')!);
  });
});

describe('ADR-245 cap nhat tung phan', () => {
  it('sync chi danh lai san pham moi hay da sua, go san pham da mat', () => {
    const index = indexOf(doc('a', 'Áo polo'), doc('b', 'Quần short'), doc('c', 'Áo khoác'));
    const stats = index.sync([
      doc('a', 'Áo polo'),
      doc('b', 'Quần short kaki'),
      doc('d', 'Váy liền'),
    ]);
    expect(stats).toMatchObject({ added: 1, updated: 1, removed: 1, unchanged: 1 });
    expect(index.size).toBe(3);
    expect(ids(index.scoreTerms(['kaki'], P))).toEqual(['b']);
    expect(index.scoreTerms(['khoác'], P).size).toBe(0);
    expect(ids(index.scoreTerms(['váy'], P))).toEqual(['d']);
  });

  it('sua roi sua lai: tu cu khong con, tu moi tim duoc', () => {
    const index = indexOf(doc('a', 'Áo polo trắng'));
    expect(index.upsert(doc('a', 'Áo polo đen'))).toBe('updated');
    expect(index.upsert(doc('a', 'Áo polo đen'))).toBe('unchanged');
    expect(index.scoreTerms(['trắng'], P).size).toBe(0);
    expect(ids(index.scoreTerms(['đen'], P))).toEqual(['a']);
  });

  it('diem sau nhieu lan them, sua, xoa (ke ca don slot) bang diem cua chi muc dung moi', () => {
    const final: IndexDoc[] = [];
    const live = new InvertedIndex();
    for (let i = 0; i < 600; i++) live.upsert(doc(`p${i}`, `Áo mẫu ${i % 7} polo`, `mô tả ${i}`));
    for (let i = 0; i < 600; i++) {
      if (i % 3 === 0) live.remove(`p${i}`);
      else if (i % 3 === 1) live.upsert(doc(`p${i}`, `Quần mẫu ${i % 5} jeans`));
    }
    for (let i = 0; i < 600; i++) {
      if (i % 3 === 1) final.push(doc(`p${i}`, `Quần mẫu ${i % 5} jeans`));
      else if (i % 3 === 2) final.push(doc(`p${i}`, `Áo mẫu ${i % 7} polo`, `mô tả ${i}`));
    }
    const fresh = indexOf(...final);
    expect(live.size).toBe(fresh.size);
    for (const term of ['polo', 'jeans', 'mẫu', 'mo ta', 'quan']) {
      const a = live.scoreTerms([term], P);
      const b = fresh.scoreTerms([term], P);
      expect(a.size).toBe(b.size);
      for (const [id, s] of b) expect(a.get(id)).toBeCloseTo(s, 9);
    }
    // Muc cua san pham da go nam lai toi lan don slot ke tiep; don slot giu phan thua duoi mot phan tu.
    expect(live.stats().postings).toBeLessThan(fresh.stats().postings * 1.5);
  });
});
