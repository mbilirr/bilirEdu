// Aşama 446: sade optik formatı + satır sonu işaretli TXT (cinsiyet/oturum) — elle giriş ve otomatik tanı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTxt, checkFields, type OptikField } from '../src/lib/deneme/optik';
import { otomatikAlanlar } from '../src/lib/deneme/optikOtomatik';
import { sadeAlanlar, sadeModelden, type SadeModel } from '../src/lib/deneme/optikSade';
import { LGS_SUBJECTS } from '../src/lib/deneme/lgs';

// 8050 düzeni: 1-8 kurum, 9-14 no, 15 sınıf, 16 şube, 17-36 ad, 37 kitapçık, 38-48 TC, 49.. dersler 20'şer, 169-171 sınav/cinsiyet/oturum
const ADLAR = ['ALİ KAYA', 'AYŞE DEMİR', 'MEHMET ÖZ', 'ZEYNEP ŞEN', 'EMRE ÇELİK', 'FATMA GÜL', 'CAN YILDIZ', 'ELİF TAŞ'];
const harf = (i: number, j: number) => 'ABCD'[(i * 7 + j * 3) % 4];
const blok = (i: number, k: number, n: number) => Array.from({ length: n }, (_, j) => harf(i + k, j)).join('').padEnd(20, ' ');
const satir = (i: number) =>
  '        ' +
  String(100 + i * 37).padStart(6, '0') +
  '8' +
  'ABCD'[i % 4] +
  ADLAR[i].padEnd(20, ' ') +
  (i % 2 ? 'B' : 'A') +
  String(10000000000 + i * 123457).slice(0, 11) +
  blok(i, 0, 20) + blok(i, 1, 10) + blok(i, 2, 10) + blok(i, 3, 10) + blok(i, 4, 20) + blok(i, 5, 20) +
  ' ' + (i % 2 ? 'E' : 'K') + (i % 3 ? '1' : '2');
const TXT = ADLAR.map((_, i) => satir(i)).join('\r\n');
const L = satir(0).length;

const elle: SadeModel = {
  bilgi: {
    name: { start: 17, width: 20 },
    surname: { start: null, width: null },
    number: { start: 9, width: 6 },
    grade: { start: 15, width: 1 },
    section: { start: 16, width: 1 },
    tc: { start: 38, width: 11 },
    booklet: { start: 37, width: 1 },
  },
  ders: { tr: 49, sos: 69, din: 89, ing: 109, mat: 129, fen: 149 },
};

test('satır 171 karakter', () => assert.equal(L, 171));

test('elle girilen format satır sonunu kapatır, hata vermez ve doğru okur', () => {
  const f = sadeAlanlar(elle, LGS_SUBJECTS, L);
  assert.deepEqual(checkFields(f), []);
  const r = parseTxt(TXT, f, 't.txt');
  assert.deepEqual(r.errors, []);
  assert.equal(r.rows.length, ADLAR.length);
  assert.equal(r.rows[1].name, 'AYŞE DEMİR');
  assert.equal(r.rows[1].number, String(137).padStart(6, '0'));
  assert.equal(r.rows[1].grade, '8');
  assert.equal(r.rows[1].section, 'B');
  assert.equal(r.rows[1].booklet, 'B');
  assert.equal(r.rows[1].answers.sos, blok(1, 1, 10).trim());
  assert.equal(r.rows[1].answers.fen, blok(1, 5, 20));
});

test('satır sonu kapatılmazsa eski hata çıkar (kök neden)', () => {
  const r = parseTxt(TXT, sadeAlanlar(elle, LGS_SUBJECTS, 0), 't.txt');
  assert.match(r.errors.join(' '), /uzun/);
});

test('boş bırakılan satır okunmaz; Soyadı yoksa ad tek kutu (ad soyad) olur', () => {
  const f = sadeAlanlar({ ...elle, bilgi: { ...elle.bilgi, tc: { start: null, width: null } } }, LGS_SUBJECTS, L);
  assert.equal(f.some((x) => x.role === 'tc'), false);
  assert.equal(f.find((x) => x.id === 'sade-name')?.role, 'fullname');
  const g = sadeAlanlar({ ...elle, bilgi: { ...elle.bilgi, surname: { start: 27, width: 10 }, name: { start: 17, width: 10 } } }, LGS_SUBJECTS, L);
  assert.equal(g.find((x) => x.id === 'sade-name')?.role, 'name');
});

test('alan listesi ↔ sade model gidiş-dönüş aynı', () => {
  const f = sadeAlanlar(elle, LGS_SUBJECTS, L);
  assert.deepEqual(sadeModelden(f, LGS_SUBJECTS), elle);
});

test('aynı derse iki blok ya da dar blok sade forma sığmaz (gelişmiş tablo)', () => {
  const iki: OptikField[] = [
    { id: 'a', label: 'T1', role: 'answers', subject: 'tr', start: 49, width: 12 },
    { id: 'b', label: 'T2', role: 'answers', subject: 'tr', start: 61, width: 8 },
  ];
  assert.equal(sadeModelden(iki, LGS_SUBJECTS), null);
  assert.equal(sadeModelden([{ id: 'c', label: 'T', role: 'answers', subject: 'tr', start: 49, width: 15 }], LGS_SUBJECTS), null);
});

test('otomatik tanı satır sonundaki cinsiyet/oturum sütunlarına rağmen çözer', () => {
  const o = otomatikAlanlar(TXT, LGS_SUBJECTS, '8');
  assert.ok(o);
  const r = parseTxt(TXT, o!.fields, 't.txt');
  const e = parseTxt(TXT, sadeAlanlar(elle, LGS_SUBJECTS, L), 't.txt');
  assert.deepEqual(r.rows.map((x) => [x.name, x.grade, x.section, x.booklet, x.answers.tr, x.answers.fen]),
    e.rows.map((x) => [x.name, x.grade, x.section, x.booklet, x.answers.tr, x.answers.fen])
  );
});
