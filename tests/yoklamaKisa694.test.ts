// Aşama 694: "Yoklama alınmadı" SMS'indeki kısa, imzalı yoklama bağlantısı (api/_yoklamaKisa.js)
import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error: düz JavaScript sunucu dosyası
import { kisaYoklamaKodu, kisaYoklamaUrl, kisaYoklamaCoz, kisaKodMu } from '../api/_yoklamaKisa.js';

const G = 'deneme-gizli-anahtar';
const E = 'etut-1765700000000-ab12c';
const T = 'teacher-1765600000000-x9z1';

test('kod üretilir ve aynı etüt/öğretmene çözülür', () => {
  const kod = kisaYoklamaKodu(E, T, G);
  assert.ok(kod && kisaKodMu(kod));
  assert.deepEqual(kisaYoklamaCoz(kod, G), { etutId: E, teacherId: T });
});

test('bağlantı kısa ve sitenin adresiyle başlar', () => {
  const url = kisaYoklamaUrl(E, T, G);
  assert.ok(url.startsWith('https://www.biliredu.com/?y='));
  assert.ok(url.length <= 75, `uzunluk ${url.length}`);
});

test('başka anahtarla imzalı kod açılmaz', () => {
  assert.equal(kisaYoklamaCoz(kisaYoklamaKodu(E, T, G), 'baska'), null);
});

test('etüt ya da öğretmen değiştirilirse kod açılmaz', () => {
  const kod = kisaYoklamaKodu(E, T, G);
  const [e, t, s] = kod.split('.');
  assert.equal(kisaYoklamaCoz(`${e.replace(/.$/, 'q')}.${t}.${s}`, G), null);
  assert.equal(kisaYoklamaCoz(`${e}.${kisaYoklamaKodu(E, 'teacher-1-abcd', G).split('.')[1]}.${s}`, G), null);
  assert.equal(kisaYoklamaCoz(`${e}.${t}.${s.replace(/^./, s[0] === 'a' ? 'b' : 'a')}`, G), null);
});

test('öneksiz kimlikler de taşınır', () => {
  const kod = kisaYoklamaKodu('demo-1', 'ogr-7', G);
  assert.deepEqual(kisaYoklamaCoz(kod, G), { etutId: 'demo-1', teacherId: 'ogr-7' });
});

test('beklenmedik karakterli kimlik ya da anahtarsız ortamda kod üretilmez', () => {
  assert.equal(kisaYoklamaKodu('etut-1/2', T, G), null);
  assert.equal(kisaYoklamaKodu(E, 'öğr', G), null);
  assert.equal(kisaYoklamaKodu('', T, G), null);
});

test('uzun e-posta kodu kısa kod sayılmaz', () => {
  assert.equal(kisaKodMu('eyJlIjoiZXR1dCJ9.abcdefghijklmnop'), false);
  assert.equal(kisaKodMu('a.b.kisa'), false);
  assert.equal(kisaYoklamaCoz('a.b.c.d', G), null);
});

test('bağlantı harf ya da rakamla biter (SMS uygulamaları kesmez)', () => {
  for (let i = 0; i < 50; i++) assert.match(kisaYoklamaUrl(`etut-17657000000${String(i).padStart(2, '0')}-ab12c`, T, G), /[0-9a-z]$/);
});

test('zaman damgalı kimlik sıkıştırılır ve geri açılır; bozuk sıkıştırma açılmaz', () => {
  const kod = kisaYoklamaKodu(E, T, G);
  assert.ok(kod.startsWith('-'));
  const [, t, s] = kod.split('.');
  assert.equal(kisaYoklamaCoz(`-ZZZ.${t}.${s}`, G), null);
});

test('SMS metni: kısa bağlantı tam olarak sonda, uzun açıklama kısaltılır', async () => {
  process.env.MAIL_SECRET_KEY = G;
  // @ts-expect-error: düz JavaScript sunucu dosyası
  const { yoklamaSmsMetni } = await import('../api/push.js');
  const e = { id: E, date: '2026-12-14', time: '15:15', subject: 'Fen Bilimleri', topic: 'x'.repeat(200), location: 'Salon' };
  const metin = yoklamaSmsMetni(e, T);
  assert.ok(metin.startsWith('Etüt yoklaması girilmedi: 14 Aralık 15:15 Fen Bilimleri. Yoklama: '));
  assert.ok(metin.endsWith(kisaYoklamaUrl(E, T, G)));
  assert.ok(metin.length <= 150, `uzunluk ${metin.length}`);
  assert.ok(yoklamaSmsMetni({ ...e, id: 'etut/bozuk' }, T).endsWith('Yoklama: https://www.biliredu.com'));
});
