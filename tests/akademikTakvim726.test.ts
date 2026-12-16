// Aşama 726: haftalık sayılar çok günlü etkinliği bir kez sayar; tatiller listede görünür, eklerken uyarır, sayfadan yönetilir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const oku = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const s = oku('components/Teacher/AkademikTakvim.tsx');

test('ana sayfalarda haftalık etkinlik sayısı tekil', () => {
  assert.match(oku('components/Home/ogretmenAna/useOgretmenAnaSayfa.tsx'), /haftaSay = [^\n]*new Set\(/);
  assert.match(oku('components/Home/MudurYardimcisiAnaSayfa.tsx'), /new Set\(hafta\.flatMap\(\(d\) => d\.akt\.map\(\(a\) => a\.key\)\)\)\.size/);
});

test('tatiller liste görünümünde de okunur ve yazılır; okunamazsa not çıkar', () => {
  assert.match(s, /tatilHatasi/);
  assert.match(s, /Tatil: \{t\.map/);
  assert.match(s, /tatiller=\{/);
});

test('etkinlik penceresi tatil gününde uyarır; tatil penceresi menüde', () => {
  const p = oku('components/Teacher/takvim/EtkinlikPenceresi.tsx');
  assert.match(p, /const tatilUyari = /);
  assert.match(p, /Seçilen günde okul yok/);
  assert.match(s, /id: 'akt-tatiller', show: dataService\.idareAlan\('ders'\)/);
  assert.match(oku('components/Teacher/takvim/TatilPenceresi.tsx'), /<DersTakvimPanel kurumId=/);
});
