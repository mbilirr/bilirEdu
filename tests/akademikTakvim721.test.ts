// Aşama 721: akademik takvim düzenleme güvenliği (bütün sınıflar, aynı ad uyarısı, zümreli etkinlik anahtarı)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('etkinlik anahtarında zümre var (sunucudaki tarih+ad+zümre anahtarıyla aynı ayrım)', () => {
  const s = oku('services/akademikTakvimService.ts');
  const satir = s.split('\n').find((l) => l.startsWith('const etkinlikAnahtari'));
  assert.ok(satir, 'etkinlikAnahtari yok');
  assert.match(satir!, /s\.zumre/);
});

test('"Bütün sınıflar" etkinliği düzenlenebilir: boş sınıf süzülmez, seçilebilir', () => {
  const s = oku('components/Teacher/takvim/EtkinlikPenceresi.tsx');
  assert.doesNotMatch(s, /siniflar\.filter\(Boolean\) : \[\]\)/);
  assert.match(s, /'Bütün sınıflar'/);
  assert.match(s, /<option value="">Bütün okul<\/option>/);
});

test('aynı gün aynı ad: uyarı + onayla üzerine yazma (eski satırlar silinecekler listesine eklenir)', () => {
  const s = oku('components/Teacher/takvim/EtkinlikPenceresi.tsx');
  assert.match(s, /confirmText: 'Üzerine yaz'/);
  assert.match(s, /etkinlikKaydet\(\[\.\.\.\(etkinlik\?\.ids \|\| \[\]\), \.\.\.ustuneYaz\]/);
});
