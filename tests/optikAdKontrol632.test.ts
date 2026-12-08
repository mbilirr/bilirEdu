import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adUyar, groupRows } from '../src/lib/deneme/eslestir';
import type { OptikRow } from '../src/lib/deneme/optik';

// Aşama 632: sözel + sayısal satırlar numarayla birleşirken ad da tutmalı. Sütunu kayan / yanlış kodlanan numara
// başka öğrencinin numarasına düşerse satır o öğrenciye eklenmez, ada göre kendi öğrencisini bulur.
const say = (line: number, number: string, name: string): OptikRow => ({ file: 'SAY', line, number, name, grade: '5', section: 'B', booklet: 'B', answers: { mat: 'ABCD', fen: 'ABCD' } });
const soz = (line: number, number: string, name: string): OptikRow => ({ file: 'SOZ', line, number, name, grade: '5', section: 'B', booklet: 'B', answers: { tr: 'ABCD', ink: 'ABCD' } });
const bul = (gs: ReturnType<typeof groupRows>, ad: string) => gs.filter((g) => g.sources.length && g.name.includes(ad));

test('632: kayan numara (0003621 → 00036) numara sahibine eklenmez, ada göre kendi satırını bulur', () => {
  const gs = groupRows([say(65, '00036', 'AESLEM KÜÇÜK'), say(84, '00036', 'ALPEREN TOSUN'), soz(36, '00036', 'ALPEREN TOSUN'), soz(55, '00362', 'ESLEM KÜÇÜK')]);
  assert.equal(gs.length, 2);
  const alp = bul(gs, 'ALPEREN');
  assert.equal(alp.length, 1);
  assert.deepEqual(alp[0].sources, ['SAY 84. satır', 'SOZ 36. satır']);
  assert.equal(alp[0].warnings.length, 0);
  const esl = bul(gs, 'ESLEM')[0];
  assert.equal(esl.number, '00362');
  assert.equal(esl.sources.length, 2);
  assert.match(esl.warnings.join(' '), /ada göre bu öğrenciye eklendi/);
});

test('632: yanlış kodlanan numara başka öğrencinin sözeline karışmaz', () => {
  const gs = groupRows([say(45, '00312', 'FEYZA TEK'), say(90, '00302', 'ERİS LİVA YALÇIN'), soz(25, '00302', 'FEYZA TEK'), soz(43, '00302', 'ERİS LİVA YALÇIN')]);
  assert.equal(gs.length, 2);
  assert.deepEqual(bul(gs, 'ERİS')[0].sources, ['SAY 90. satır', 'SOZ 43. satır']);
  assert.deepEqual(bul(gs, 'FEYZA')[0].sources, ['SAY 45. satır', 'SOZ 25. satır']);
  assert.equal(bul(gs, 'FEYZA')[0].number, '00312');
});

test('632: ad tutmayan ve başka yerde eşi olmayan satır ayrı kalır (uyarıyla)', () => {
  const gs = groupRows([say(1, '00050', 'AHMET YILMAZ'), soz(1, '00050', 'AHMET YILMAZ'), soz(2, '00050', 'ZEYNEP KAYA')]);
  assert.equal(gs.length, 2);
  assert.match(bul(gs, 'ZEYNEP')[0].warnings.join(' '), /ad tutmadığı için ayrı tutuldu/);
  assert.equal(bul(gs, 'AHMET')[0].sources.length, 2);
});

test('632: optik okuma kusurlu ad aynı numarada yine birleşir', () => {
  const gs = groupRows([say(1, '00347', 'UMUT BERK YILMAZ'), soz(1, '00347', 'UMUT BERK YILM Z')]);
  assert.equal(gs.length, 1);
  const gs2 = groupRows([say(1, '00049', 'TURGUT ALP KARAKURT'), soz(1, '00049', 'TU  U  ALP KARAKURT')]);
  assert.equal(gs2.length, 1);
  assert.equal(adUyar('', 'ALİ VELİ'), true); // ad okunamamışsa numara yeterli
  assert.equal(adUyar('FEYZA TEK', 'ERİS LİVA YALÇIN'), false);
});

test('632: aynı öğrencinin aynı derste iki kâğıdı eski gibi uyarıyla ayrı kalır', () => {
  const gs = groupRows([say(1, '00010', 'ALİ KAYA'), say(2, '00010', 'ALİ KAYA')]);
  assert.equal(gs.length, 2);
  assert.ok(gs.every((g) => g.warnings.some((w) => w.includes('birden fazla satırda var'))));
});
