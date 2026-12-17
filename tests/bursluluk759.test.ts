// Aşama 759: ana sayfa kartı verisi, İOKBS düzeyleri, yedek tabloları, KVKK günlük görevi
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bursKartVerisi } from '../src/lib/bursluluk/kart';
import { IOKBS_ADIMLARI, IOKBS_DUZEYLERI, bosSinav, type BursSinav } from '../src/lib/bursluluk/tipler';

const sayi = { aday: 3, kurum: 1, salon: 1, yerlesen: 3, geldi: 0, puanli: 0, kvkksiz: 0, iokbs: 0 };
const s = (x: Partial<BursSinav>): BursSinav => ({ ...bosSinav('kurum'), id: 'x', durum: 'yayinda', created_at: '', updated_at: '', sayi, ...x }) as BursSinav;

test('bursKartVerisi: kapanmamış en yakın kurum sınavı ve İOKBS’nin bugünden sonraki ilk tarihi', () => {
  const l = [
    s({ id: 'a', ad: 'Eski', tarih: '2026-01-10', durum: 'kapandi' }),
    s({ id: 'b', ad: 'Mart', tarih: '2027-03-01' }),
    s({ id: 'c', ad: 'Ocak', tarih: '2027-01-17' }),
    s({ id: 'd', ad: 'İOKBS', tur: 'iokbs', iokbs: { basvuru_bas: '2026-12-01', basvuru_bit: '2027-02-10', sinav: '2027-04-20' } }),
  ];
  const v = bursKartVerisi(l, '2026-12-17');
  assert.equal(v.kurum?.id, 'c');
  assert.deepEqual(v.iokbs, { ad: 'İOKBS başvurusu biter', tarih: '2027-02-10' });
  const bos = bursKartVerisi([s({ durum: 'kapandi' })], '2026-12-17');
  assert.equal(bos.kurum, null);
  assert.equal(bos.iokbs, null);
});

test('İOKBS: düzeyler SQL ile aynı (5-7, 9-11), adımlarda TC / şifre yok', () => {
  assert.deepEqual(IOKBS_DUZEYLERI, [5, 6, 7, 9, 10, 11]);
  assert.deepEqual(IOKBS_ADIMLARI.map((a) => a.k), ['basvuru', 'belge', 'girdi']);
  const sayfa = readFileSync(new URL('../src/components/Teacher/bursluluk/Iokbs.tsx', import.meta.url), 'utf8') + readFileSync(new URL('../src/components/Teacher/bursluluk/IokbsPenceresi.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(sayfa, /\btc\s*:|io-tc|sifre\s*:/i, 'TC / şifre alanı yok');
});

test('yedek: dört bursluluk tablosu; aday sütunlarında sonuç bağlantı özeti YOK; izin yoksa tablo atlanır', () => {
  const m = readFileSync(new URL('../src/services/maintenanceService.ts', import.meta.url), 'utf8');
  for (const t of ['burs_sinav', 'burs_salon', 'burs_aday', 'burs_iokbs']) assert.match(m, new RegExp(`table: '${t}'`));
  const aday = m.slice(m.indexOf("table: 'burs_aday'"), m.indexOf("table: 'burs_iokbs'"));
  assert.doesNotMatch(aday, /sonuc_kod_ozet/);
  assert.match(m, /def\.table\.startsWith\('burs_'\) && e\?\.code === '42501'/);
});

test('günlük görev: anonimleştirme service ile çağrılır, yanıtta yalnız sayı; ana sayfa kartı yalnız Müdür ve Müdür Yrd.', () => {
  const m = readFileSync(new URL('../api/mail.js', import.meta.url), 'utf8');
  assert.match(m, /rpc\/burs_anonimlestir', \{ token: 'service'/);
  assert.match(m, /bursAnonim,/);
  for (const f of ['MudurAnaSayfa', 'MudurYardimcisiAnaSayfa']) assert.match(readFileSync(new URL(`../src/components/Home/${f}.tsx`, import.meta.url), 'utf8'), /<BursKarti go=\{git\} \/>/);
  const kart = readFileSync(new URL('../src/components/Home/BursKarti.tsx', import.meta.url), 'utf8');
  assert.match(kart, /if \(!aktif\) return;/, 'yetkisizse istek atılmaz');
});
