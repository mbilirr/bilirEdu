import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Aşama 751: Talepler küçük düzeltmeleri (arayüz). Veritabanı kısmı tests/veritabani/talepVt.test.ts'te (751 sınamaları).
const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const oku = (p: string) => fs.readFileSync(path.join(kok, p), 'utf8');
const T = 'src/components/Teacher/talep/';
const gelen = oku(T + 'GelenTalepler.tsx');
const benim = oku(T + 'Taleplerim.tsx');
const ayar = oku(T + 'BirimAyari.tsx');
const form = oku(T + 'TalepFormu.tsx');
const ek = oku('src/lib/talepEk.ts');

test('B4-01: yer listesi alıcı adayı olmasa da düzenlenir', () => {
  const i = ayar.indexOf('Yerler / derslikler');
  const once = ayar.slice(ayar.lastIndexOf('</fieldset>', i), i);
  assert.doesNotMatch(once, /adaylar\.length > 0 && \(\s*<label/);
});

test('B5-01: fazla dosya uyarılır, HEIC JPEG\'e çevrilmeye çalışılır', () => {
  assert.match(form, /fazlası alınmadı/);
  assert.match(ek, /if \(tip === 'application\/pdf'\) \{/);
});

test('B8-01: liste ekrandayken yenileme hatası gösterilir', () => {
  for (const s of [gelen, benim]) assert.match(s, /hata && <YuklemeHatasi mesaj="Liste güncellenemedi/);
});

test('B12-01, B21-02: metinler var olan düğmeyi ve kanaldan bağımsız bildirimi söyler', () => {
  assert.doesNotMatch(gelen, /"Satın alma birimi" düğmesinden/);
  assert.doesNotMatch(gelen, /SMS gider/);
});

test('B17-01: birim ayarı canlı yenilemede okunmaz, Ayarlar kaydında okunur', () => {
  const okuGovde = gelen.slice(gelen.indexOf('const oku = useCallback'), gelen.indexOf('}, []);', gelen.indexOf('const oku = useCallback')));
  assert.doesNotMatch(okuGovde, /talepAyarOku/);
  assert.match(gelen, /\}, \[ayarSurum\]\);/);
  assert.match(oku(T + 'TalepSayfasi.tsx'), /ayarSurum=\{yenile\}/);
});

test('B21-01: gelen talep satırında eylem düğmeleri aynı enli', () => {
  assert.doesNotMatch(gelen, /ui-btn-sm h-8 w-24 text-xs/);
});
