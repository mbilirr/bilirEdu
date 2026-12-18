import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-ignore — sunucu dosyası düz JavaScript
import { uygulamaTanimiIcerik } from '../api/push.js';
import { uygulamaAdi, GENEL_AD } from '../src/lib/uygulamaAdi';

// Aşama 762: ana ekrandaki uygulama adı kurumun adı (iPhone bildiriminde "<ad> sitesinden").
test('büyük harfli kurum adı Türkçe başlık yazımına çevrilir', () => {
  assert.equal(uygulamaAdi('İSABET ORTAOKULU'), 'İsabet Ortaokulu');
  assert.equal(uygulamaAdi('IŞIK KOLEJİ'), 'Işık Koleji');
});
test('karışık yazılmış ad aynen kalır, boş ad genel ad', () => {
  assert.equal(uygulamaAdi('fenciBilir'), 'fenciBilir');
  assert.equal(uygulamaAdi('  '), GENEL_AD);
  assert.equal(uygulamaAdi(''), 'biliredu');
});
test('sunucu tanımı public/manifest.json ile aynı, yalnız ad farklı', () => {
  const asil = JSON.parse(readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(uygulamaTanimiIcerik('biliredu'), asil);
  const k = uygulamaTanimiIcerik('İsabet Ortaokulu');
  assert.deepEqual({ ...k, name: asil.name, short_name: asil.short_name }, asil);
  assert.equal(k.name, 'İsabet Ortaokulu');
  assert.equal(k.id, '/');
});
test('sunucu adı temizler: denetim karakteri ve < > atılır, 40 harf, boşsa genel ad', () => {
  assert.equal(uygulamaTanimiIcerik('A<b>\nC').name, 'AbC');
  assert.equal(uygulamaTanimiIcerik('x'.repeat(60)).name.length, 40);
  assert.equal(uygulamaTanimiIcerik('').name, 'biliredu');
});
