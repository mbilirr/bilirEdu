import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ozet360, donemAraligi } from '../src/lib/ogrenci360';

// Aşama 435: öğrenci 360° karnesi hesapları (ogrenci_360 ham verisinden)
const ham = {
  bas: '2026-11-01', bit: '2026-11-29',
  kartlar: ['devam', 'odev', 'etut', 'plan', 'deneme', 'soru'],
  ogrenci: { id: 's1', ad: 'Elif', no: '412', sinif: '8/C', sinif_ogretmeni: 'Kemal Onarıcı' },
  devam_gun: [{ t: '2026-11-03', n: 2, a: 1, l: 0, x: 0 }, { t: '2026-11-04', n: 2, a: 2, l: 0, x: 0 }, { t: '2026-11-05', n: 6, a: 0, l: 1, x: 0 }],
  devam_ders: [{ d: 'Matematik', n: 4, a: 1, l: 0 }, { d: 'Fen Bilimleri', n: 6, a: 2, l: 1 }],
  izin: [{ t: '2026-11-10', tur: 'raporlu' }],
  odev: [{ st: 'on_time', v: '2026-11-02', son: '2026-11-05' }, { st: null, v: '2026-11-03', son: '2026-11-06' }, { st: 'late', v: '2026-11-04', son: '2026-11-07' }, { st: null, v: '2026-11-20', son: '2026-11-25' }, { st: null, v: '2026-12-05', son: '2026-12-10' }],
  etut: [{ d: 'Fen', st: 'absent', t: '2026-11-26' }, { d: 'Fen', st: 'absent', t: '2026-11-19' }, { d: 'Mat', st: 'present', t: '2026-11-18' }, { d: 'Mat', st: null, t: '2026-12-01' }],
  plan: [{ w: '2026-11-02', n: 10, y: 8 }, { w: '2026-11-09', n: 10, y: 3 }],
  deneme: [{ ad: 'HBS 1', net: 68 }, { ad: 'HBS 2', net: 61.5, puan: 378 }],
  soru: { toplam: 40, gun: 1, dersler: [{ d: 'Matematik', n: 25 }] }, kitap: 2,
};

test('devam: oran, özürsüz gün, ders sırası', () => {
  const o = ozet360(ham, '2026-11-29');
  assert.equal(o.devam?.ders, 10);
  assert.equal(o.devam?.gelmedi, 3);
  assert.equal(o.devam?.oran, 70);
  assert.equal(o.devam?.ozursuzGun, 1); // yalnız bütün dersleri "gelmedi" olan gün
  assert.equal(o.devam?.serit.length, 30);
  assert.equal(o.devam?.dersler[0].ad, 'Fen Bilimleri');
  assert.equal(o.devam?.dersler[0].kisa, 'F.B');
});

test('ödev: ileri tarihli ödev sayılmaz', () => {
  const o = ozet360(ham, '2026-11-29');
  assert.equal(o.odev?.verilen, 4);
  assert.equal(o.odev?.teslim, 2);
  assert.equal(o.odev?.oran, 50);
});

test('dikkat şeridi kuralları', () => {
  const o = ozet360(ham, '2026-11-29');
  assert.ok(o.dikkat.includes('Derse devam %70'));
  assert.ok(o.dikkat.includes('Fen etüdüne 2 kez gelmedi'));
  assert.ok(o.dikkat.includes('Son denemede net 6,5 düştü'));
  assert.ok(o.dikkat.includes('Son hafta plan %30'));
  assert.ok(!o.dikkat.some((x) => x.startsWith('Ödev'))); // %50 eşiğin altında değil
});

test('kapalı bölüm kartı yok', () => {
  const o = ozet360({ ...ham, kartlar: ['soru'] }, '2026-11-29');
  assert.equal(o.devam, null);
  assert.equal(o.odev, null);
  assert.equal(o.soru?.kitap, 2);
});

test('dönem aralıkları', () => {
  assert.deepEqual(donemAraligi('ay', '2026-11-29'), ['2026-11-01', '2026-11-29']);
  assert.deepEqual(donemAraligi('yil', '2026-11-29'), ['2026-09-01', '2026-11-29']);
  assert.deepEqual(donemAraligi('yil', '2027-03-10'), ['2026-09-01', '2027-03-10']);
  assert.deepEqual(donemAraligi('donem', '2027-03-10'), ['2027-02-01', '2027-03-10']);
  assert.deepEqual(donemAraligi('hafta', '2026-11-29'), ['2026-11-23', '2026-11-29']); // Pazar → haftanın Pazartesisi
});
