import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keysetIleOku } from '../src/lib/sayfaliOkuma';

// Aşama 599 (hız raporu H12): sınır aşılınca yarım liste "tamamı" diye dönmez
const tablo = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'k' + String(i).padStart(6, '0') }));
const getir = (rows: any[], sayfa: number) => async (son: unknown) => {
  const kalan = son === null ? rows : rows.filter((r) => r.id > (son as string));
  return { data: kalan.slice(0, sayfa), error: null };
};

test('sınırdan fazla satır varsa kesik işaretlenir', async () => {
  const r = await keysetIleOku(getir(tablo(3500), 1000), 1000, 2000);
  assert.equal(r.kesik, true);
});

test('tam sınır kadar satır varsa kesik sayılmaz (bir sayfa daha sorulur)', async () => {
  const r = await keysetIleOku(getir(tablo(2000), 1000), 1000, 2000);
  assert.equal(r.kesik, undefined);
  assert.equal(r.data!.length, 2000);
});

test('sınırın altında liste tam döner', async () => {
  const r = await keysetIleOku(getir(tablo(1500), 1000), 1000, 2000);
  assert.equal(r.kesik, undefined);
  assert.equal(r.data!.length, 1500);
});
