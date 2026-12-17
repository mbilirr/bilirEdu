import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kisaAd, sinifSirasi, type TurnuvaSatiri } from '../src/lib/turnuvaSira';

const s = (studentId: string, classAd: string, puan: number): TurnuvaSatiri => ({ studentId, ad: studentId, classId: classAd, classAd, puan, dogru: 0, toplam: 0, oyunSayisi: 1, sira: 0 });

test('turnuva: sınıf sırası ortalama puanla; kalabalık sınıf öne geçmez, eşitlikte çok oynayan önde ve aynı sıra paylaşılır', () => {
  const l = sinifSirasi([s('a', '8/A', 300), s('b', '8/A', 100), s('c', '8/B', 250), s('d', '8/C', 200), s('e', '8/C', 200), s('f', '8/D', 200), s('g', '8/D', 200)]);
  assert.deepEqual(
    l.map((x) => [x.classAd, x.ortalama, x.oynayan, x.sira]),
    [['8/B', 250, 1, 1], ['8/A', 200, 2, 2], ['8/C', 200, 2, 2], ['8/D', 200, 2, 2]]
  );
  assert.deepEqual(sinifSirasi([]), []);
});

test('turnuva: tahtada kısa ad', () => {
  assert.equal(kisaAd('Ayşe Nur yılmaz'), 'Ayşe Nur Y.');
  assert.equal(kisaAd('Ali Y.'), 'Ali Y.');
  assert.equal(kisaAd('  Ece  '), 'Ece');
  assert.equal(kisaAd('ismail ışık'), 'ismail I.');
});

// Aşama 737 (B11-02): sınıf sırası katılımla ağırlıklı — 2 kişinin oynadığı sınıf 30 kişinin oynadığını geçemez
test('turnuva 737: sınıf puanı = ortalama × katılım oranı; mevcut bilinmiyorsa ortalama', () => {
  const m = (studentId: string, classAd: string, puan: number, sinifMevcut: number): TurnuvaSatiri => ({ ...s(studentId, classAd, puan), sinifMevcut });
  const az = [m('a', '8/A', 190, 30), m('b', '8/A', 190, 30)]; // 2/30 oynadı, ortalama 190
  const cok = Array.from({ length: 27 }, (_, i) => m('c' + i, '8/B', 150, 30)); // 27/30 oynadı, ortalama 150
  const l = sinifSirasi([...az, ...cok]);
  assert.deepEqual(
    l.map((x) => [x.classAd, x.ortalama, x.katilim, x.puan, x.sira]),
    [['8/B', 150, 90, 135, 1], ['8/A', 190, 7, 13, 2]]
  );
  // 737 SQL'i yok (mevcut 0): eski kural, ortalama
  const eski = sinifSirasi([s('a', '8/A', 190), s('b', '8/B', 150)]);
  assert.deepEqual(eski.map((x) => [x.classAd, x.puan, x.katilim]), [['8/A', 190, null], ['8/B', 150, null]]);
  // sınıf değiştiren öğrenci yüzünden oynayan mevcuttan çok görünürse katılım %100'ü geçmez
  assert.equal(sinifSirasi([m('a', '8/C', 80, 1), m('b', '8/C', 80, 1)])[0].katilim, 100);
});
