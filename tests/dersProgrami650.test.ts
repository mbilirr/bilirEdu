// Aşama 650: güne / kademeye göre ek zil (isteğe bağlı) — kaynak denetimi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('ders saati: ek zil yoksa kurumun tek zil listesi', () => {
  const s = oku('services/dersService.ts');
  assert.match(s, /if \(h\.zilBas\) return \{ bas: h\.zilBas, bit: h\.zilBit \|\| '' \};\n  return ayar\?\.saatler\[h\.sira - 1\] \|\| \{ bas: '', bit: '' \};/);
  assert.match(s, /zilBas: h\.zil_bas \? String\(h\.zil_bas\) : null/);
});

test('SQL kurulu değilse ek zil bölümü çökmeden uyarır', () => {
  assert.match(oku('services/dersService.ts'), /if \(\/does not exist\|could not find\|schema cache\/i\.test\(String\(r\.error\?\.message \|\| ''\)\)\) return null;/);
  assert.match(oku('components/Admin/EkZilPanel.tsx'), /kayitli === null \?/);
});

test('ek zil bölümü Ders saatleri adımında', () => {
  assert.match(oku('components/Admin/DersYonetimi.tsx'), /<EkZilPanel kurumId=\{kurumId\} classes=\{classes\} \/>/);
});

test('öğretmen ve öğrenci ekranları dersin kendi saatini okur', () => {
  assert.match(oku('components/Teacher/DersProgramim.tsx'), /const zilOf = useCallback\(\(h: HaftaHucre\) => hucreSaati\(h, ayar\), \[ayar\]\);/);
  assert.match(oku('components/Home/ogretmenAna/useOgretmenAnaSayfa.tsx'), /hucreSaati\(h, ayar\)/);
  assert.match(oku('components/Student/OgrenciAnaSayfa.tsx'), /const s = hucreSaati\(h, ayar\);/);
  assert.match(oku('components/Student/StudentDersProgrami.tsx'), /hucreSaati\(h, ayar\)\.bas/);
});

test('öğretmen ana sayfası grup yoklaması eksikse "alındı" demez (649)', () => {
  assert.match(oku('components/Home/ogretmenAna/useOgretmenAnaSayfa.tsx'), /if \(h\.oturum && !h\.grupEksik\) return 'ok';/);
});
