// Aşama 758: puan hesabı, cevap anahtarı, optik ve Excel'den puan, sonuç sayfası ve SMS gizliliği
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anahtarTemizle, cevapPuanla, excelPuanSatirlari, optikSatirlari, oranYaz, puanHesapla, sunucuSatiri } from '../src/lib/bursluluk/puan';
import type { OptikRow } from '../src/lib/deneme/optik';
import * as v from '../api/_veli.js';

test('puanHesapla: SQL burs_puan_hesap ile aynı (dyd3 eksiye düşmez, 3 basamak)', () => {
  assert.equal(puanHesapla('dogru', 20, 3), 20);
  assert.equal(puanHesapla('dyd3', 20, 3), 19);
  assert.equal(puanHesapla('dyd3', 10, 1), 9.667);
  assert.equal(puanHesapla('dyd3', 1, 9), 0);
  assert.equal(puanHesapla('dogru', null, 0), null);
});

test('anahtarTemizle ve cevapPuanla: numaralı anahtar okunur, boş ve geçersiz işaret boş sayılır', () => {
  assert.equal(anahtarTemizle('1A 2b, 3C\t4d 5E'), 'ABCDE');
  assert.deepEqual(cevapPuanla('AB D*', 'ABCDE'), { d: 3, y: 0, b: 2 });
  assert.deepEqual(cevapPuanla('EEEEE', 'ABCDE'), { d: 1, y: 4, b: 0 });
  assert.deepEqual(cevapPuanla('AB', 'ABCDE'), { d: 2, y: 0, b: 3 });
});

const satir = (no: string, cevap: Record<string, string>, line = 1): OptikRow => ({ file: 'o.txt', line, number: no, name: 'GİZLİ AD', grade: '', section: '', booklet: '', answers: cevap });

test('optikSatirlari: aday no eşleşir (baştaki sıfır atılır), düzeyin anahtarı kullanılır, sorunlar ayrılır', () => {
  const duz = new Map([
    ['1001', 5],
    ['1002', 6],
  ]);
  const l = optikSatirlari([satir('01001', { tr: 'AB', mat: 'CD' }), satir('1002', { tr: 'AAAA' }, 2), satir('1001', { tr: 'A' }, 3), satir('7', { tr: 'A' }, 4), satir('', {}, 5)], duz, { 5: 'ABCD', 6: '' });
  assert.deepEqual(
    l.map((s) => [s.aday_no, s.d, s.sorun]),
    [
      ['1001', 4, null],
      ['1002', null, '6. sınıf cevap anahtarı girilmedi'],
      ['1001', null, 'Aynı aday no ikinci kez'],
      ['7', null, 'Bu sınavda bu aday no yok'],
      ['', null, 'Aday no okunamadı'],
    ],
  );
  // ad ve TC sunucuya gitmez
  assert.deepEqual(Object.keys(sunucuSatiri(l[0])).sort(), ['acik', 'aday_no', 'b', 'd', 'y']);
});

test('excelPuanSatirlari: başlıklar Türkçe okunur, geçersiz satırlar sebebiyle ayrılır', () => {
  const headers = ['Aday No', 'Ad Soyad', 'Doğru', 'Yanlış', 'Boş', 'Açık Uçlu'];
  const r = (n: number, vals: string[]) => ({ rowNumber: n, values: Object.fromEntries(headers.map((h, i) => [h, vals[i] ?? ''])) });
  const duz = new Map([
    ['1001', 5],
    ['1002', 5],
    ['1003', 5],
  ]);
  const l = excelPuanSatirlari(headers, [r(2, ['1001', 'A', '18', '2', '0', '7,5']), r(3, ['1002', 'B', '-1']), r(4, ['1003', 'C', '']), r(5, ['1001', 'A', '3']), r(6, ['1004', 'D', '3']), r(7, ['', '', ''])], duz);
  assert.equal(l.length, 5);
  assert.deepEqual(l[0], { aday_no: '1001', d: 18, y: 2, b: 0, acik: 7.5, kaynak: 'satır 2', sorun: null });
  assert.equal(l[1].sorun, 'Doğru, yanlış, boş 0 ya da pozitif tam sayı olmalı');
  assert.equal(l[2].sorun, 'Doğru sayısı yok');
  assert.equal(l[3].sorun, 'Aynı aday no ikinci kez');
  assert.equal(l[4].sorun, 'Bu sınavda bu aday no yok');
  assert.deepEqual(excelPuanSatirlari(['Ad', 'Puan'], [], duz), [], 'aday no / doğru sütunu yoksa boş');
});

test('oranYaz: karar okunuşu', () => {
  assert.equal(oranYaz(null), '—');
  assert.equal(oranYaz(0), 'Burs yok');
  assert.equal(oranYaz(50), '%50');
});

const veri = { kurum: 'Örnek Kolej', sinav: 'Bursluluk 2027', tarih: '2027-01-17', duzey: 6, ad_soyad: 'Ayşe Nur Yılmaz', aday_no: '1004', puan: 18.667, sira_no: 2, toplam: 40, karar_oran: 50, kapsam: 'Öğrenim ücreti', sure: '1 eğitim yılı', bitis: '2027-04-17T10:00:00Z' };

test('bursSonucSayfasi: ad baş harfle kısalır, puan / sıra / burs görünür, betik yok, dizinlenmez', () => {
  const h = v.bursSonucSayfasi(veri);
  assert.match(h, /Ayşe Nur Y\./);
  assert.doesNotMatch(h, /Yılmaz/);
  assert.match(h, /18,667/);
  assert.match(h, /\/ 40/);
  assert.match(h, /%50 burs/);
  assert.match(h, /Öğrenim ücreti · 1 eğitim yılı/);
  assert.match(h, /noindex,nofollow/);
  assert.doesNotMatch(h, /<script/i);
  const yok = v.bursSonucSayfasi({ ...veri, karar_oran: 0 });
  assert.match(yok, /Burs kazanılamadı/);
  assert.doesNotMatch(yok, /Öğrenim ücreti/);
  assert.match(v.bursSonucSayfasi({ ...veri, ad_soyad: '<b>x</b> y' }), /&lt;b&gt;x&lt;\/b&gt;/);
});

test('bursSmsMetni: SMS ad, puan ve burs YAZMAZ; kod 22 karakter ve sayfa biçimine uyar', () => {
  const k = v.bursKod();
  assert.ok(v.isTokenShape(k));
  assert.notEqual(k, v.bursKod());
  const m = v.bursSmsMetni('Örnek Kolej', `https://www.biliredu.com/api/mail?burs=${k}`);
  assert.doesNotMatch(m, /Ayşe|18|%50/);
  assert.match(m, /^Örnek Kolej: bursluluk sınavı sonucu hazır\. Sonuç: https:/);
  assert.match(v.hashToken(k), /^[0-9a-f]{64}$/);
});

test('api/mail.js: burs-sonuc eylemi tek seferlik, SMS gizli metinle, sayfa dondurma denetimli; yeni api dosyası yok', () => {
  const m = readFileSync(new URL('../api/mail.js', import.meta.url), 'utf8');
  assert.match(m, /case 'burs-sonuc':/);
  assert.match(m, /'etut-veli-yoklama', 'burs-sonuc'\]\)/);
  assert.match(m, /text: vm\.bursSmsMetni\(kurumAd, url\)/);
  const ac = m.slice(m.indexOf('async function bursSonucAc'), m.indexOf('async function bursSonucAc') + 1400);
  assert.match(ac, /kurumDondurulmus/);
  assert.match(ac, /X-Robots-Tag/);
  assert.match(m, /rpc\/burs_sonuc_hazirla', \{ token: caller\.token/);
  const policy = readFileSync(new URL('../api/_notifyPolicy.js', import.meta.url), 'utf8');
  assert.doesNotMatch(policy, /burs/, 'bildirim politikası değiştirilmedi');
});
