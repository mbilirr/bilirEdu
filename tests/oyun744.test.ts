// Aşama 744: çark puan notu (B9-01) ve oyun silme onayında belirgin "geri alınamaz" uyarısı
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARK_PUAN_NOTU_OGRENCI, CARK_PUAN_NOTU_OGRETMEN, puanSansaBagli } from '../src/lib/oyunTurleri';
import { SILME_UYARI, silmeYazisi } from '../src/lib/oyunSilme';

test('çark notu yalnız Kelime çarkında; ekranlar notu tek yerden okur', () => {
  assert.equal(puanSansaBagli('cark'), true);
  for (const m of ['quiz', 'savunma', 'bulmaca', 'hafiza', 'calisma']) assert.equal(puanSansaBagli(m), false, m);
  assert.match(CARK_PUAN_NOTU_OGRETMEN, /şansa/);
  assert.match(CARK_PUAN_NOTU_OGRENCI, /şansa/);
  const detay = readFileSync('src/components/Teacher/oyunlar/OyunDetay.tsx', 'utf8');
  const sayfa = readFileSync('src/components/Public/OyunOynaPage.tsx', 'utf8');
  assert.ok(detay.includes('{CARK_PUAN_NOTU_OGRETMEN}') && detay.includes('puanSansaBagli(oyun.mod)'));
  assert.ok(sayfa.includes('{CARK_PUAN_NOTU_OGRENCI}') && sayfa.includes('puanSansaBagli(bilgi.mod)'));
});

test('silme onayı: "Emin misiniz" başlığı, ayrı "geri alınamaz" kutusu; açıklamada tekrar edilmez', () => {
  assert.match(SILME_UYARI, /^Silinen oyun geri alınamaz\./);
  const onay = readFileSync('src/components/Teacher/oyunlar/OyunSilOnayi.tsx', 'utf8');
  assert.ok(onay.includes('title="Emin misiniz? Oyun silinecek"'));
  assert.ok(onay.includes('{SILME_UYARI}'));
  for (const e of [null, { ogrenci: 0, bitiren: 0, turnuva: 0 }, { ogrenci: 5, bitiren: 3, turnuva: 2 }]) {
    assert.doesNotMatch(silmeYazisi('X', e), /geri alınamaz/);
  }
});
