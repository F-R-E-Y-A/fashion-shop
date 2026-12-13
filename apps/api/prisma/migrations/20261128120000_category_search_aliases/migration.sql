-- Nguon tu dien danh muc chuyen tu ma sang cot categories.search_aliases (admin sua duoc).
-- Cot NOT NULL de truy van raw khong gap NULL; backfill alias mac dinh cua cay danh muc seed.
ALTER TABLE "categories" ADD COLUMN "search_aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "categories" SET "search_aliases" = ARRAY['sơ mi', 'somi', 'sơmi', 'shirt']::TEXT[] WHERE "slug" = 'ao-so-mi';
UPDATE "categories" SET "search_aliases" = ARRAY['áo phông', 'thun', 'phông', 't-shirt', 'tshirt', 'áo tee']::TEXT[] WHERE "slug" = 'ao-thun';
UPDATE "categories" SET "search_aliases" = ARRAY['khoác', 'áo gió', 'jacket']::TEXT[] WHERE "slug" = 'ao-khoac';
UPDATE "categories" SET "search_aliases" = ARRAY['quần đùi', 'quần sooc', 'quần shorts', 'short', 'shorts', 'quần ngắn']::TEXT[] WHERE "slug" = 'quan-short';
UPDATE "categories" SET "search_aliases" = ARRAY['dây lưng', 'dây nịt', 'belt']::TEXT[] WHERE "slug" = 'that-lung';
UPDATE "categories" SET "search_aliases" = ARRAY['nón', 'mũ lưỡi trai']::TEXT[] WHERE "slug" = 'mu';
