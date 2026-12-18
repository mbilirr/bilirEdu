import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 776: sol menüde "Yoklama" (yalnız bekleyen varsa, "Ders"in altında; tıklayınca en eski yoklama açılır)
const oku = (f: string) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

test('istek bir kez işlenir; etüt sayısı ana sayfa kuralıyla (son 14 gün, benim, eksik)', () => {
  const l = oku('lib/bekleyenYoklama.ts');
  assert.match(l, /if \(istekNo <= islenenNo\) return false;\n  islenenNo = istekNo;/);
  assert.match(l, /e\.date >= sinir && e\.date <= bugun && benimMi\(e\) && isEtutAttendanceMissing\(e, simdi\)/);
  assert.match(l, /Date\.now\(\) - sonOkuma < 60_000/);
  assert.match(l, /document\.visibilityState === 'visible'/);
});

test('düğme yalnız sayı > 0 iken, Ders grubunun hemen altında; telefon/tablet listesi değişmez', () => {
  const m = oku('components/Layout/SolMenu.tsx');
  assert.match(m, /export function yoklamaOgesiEkle/);
  assert.match(m, /if \(sayi <= 0\) return ogeler;/);
  assert.match(m, /o\.id === 'g_ders' \|\| o\.id === 'grades'/);
  const app = oku('App.tsx');
  assert.match(app, /anaSayfaTuru\(\) === 'ogretmen'/);
  assert.match(app, /yoklamaOgesiEkle\(ogretmenMenuOgeleri/);
  assert.doesNotMatch(oku('components/Layout/BottomNav.tsx'), /yoklamaOgesiEkle/);
});

test('ana sayfa okuduğu listeyi paylaşır (ikinci okuma yok), istekle en eski yoklamayı açar', () => {
  const h = oku('components/Home/ogretmenAna/useOgretmenAnaSayfa.tsx');
  assert.match(h, /bekleyenDersYaz\(b\)/);
  assert.match(h, /y\.reduce\(\(a, b\) => \(b\.yas > a\.yas \? b : a\)\)\.on\(\)/);
});
