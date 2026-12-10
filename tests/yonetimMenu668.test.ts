// Aşama 668: Yönetim menüsü gruplu; kimlikler eskisiyle aynı, Güvenlik eklendi (kaynak metinden; tarayıcı gerekmez)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const k = fs.readFileSync(new URL('../src/components/Layout/altSayfalar.ts', import.meta.url), 'utf8');
const nesne = (ad: string) => {
  const m = new RegExp(`export const ${ad}[^=]*= \\{([\\s\\S]*?)\\}`).exec(k);
  return m ? [...m[1].matchAll(/^\s*(\w+):/gm), ...m[1].matchAll(/[{,]\s*(\w+):/g)].map((x) => x[1]) : [];
};
const kurum = [...new Set(nesne('YONETIM_KURUM_AD'))];
const grupBlok = /YONETIM_KURUM_GRUPLARI[\s\S]*?\];/.exec(k)?.[0] || '';
const gruplu = [...grupBlok.matchAll(/sayfalar: \[([^\]]*)\]/g)].flatMap((x) => [...x[1].matchAll(/'(\w+)'/g)].map((y) => y[1]));

test('her kurum sayfası tam bir grupta, eski kimlikler korunuyor', () => {
  assert.deepEqual([...gruplu].sort(), [...kurum].sort());
  for (const id of ['genel', 'ogretmen', 'ogrenci', 'roller', 'bolumler', 'dersler', 'yil', 'gecmis', 'guvenlik']) assert.ok(kurum.includes(id), id);
  assert.equal(gruplu[0], 'ogretmen');
  assert.match(k, /ilk: 'ogretmen', sayfalar: yonetimKurum/);
});

test('sistem sahibinde Güvenlik Bildirim ile Yedek arasında', () => {
  assert.match(k, /YONETIM_UST_AD = \{ kurumlar: 'Kurumlar', bildirim: 'Bildirim ve SMS', guvenlik: 'Güvenlik', yedek: 'Yedek ve bakım', kendi: 'Kendi alanım' \}/);
});

test('başlık satırı seçilemez ve sayılmaz', () => {
  assert.match(k, /liste\.filter\(\(x\) => !x\.baslik\)\.length < 2/);
  assert.match(k, /x\.id === id && !x\.baslik/);
});
