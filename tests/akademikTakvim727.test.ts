// Aşama 727: eğitim yılı 15 Ağustos – 14 Temmuz (mesleki çalışma ve seminer günleri girilebilir, yıllar çakışmaz)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sayfaAyi } from '../src/lib/akademikSinif';
const oku = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('yıl aralığı ve yıl geçişi aynı sınırda', () => {
  const s = oku('services/akademikTakvimService.ts');
  assert.match(s, /yilAraligi = \(y: number\) => \(\{ bas: `\$\{y\}-08-15`, bit: `\$\{y \+ 1\}-07-14` \}\)/);
  assert.match(s, /m > 7 \|\| \(m === 7 && d\.getDate\(\) >= 15\)/);
  assert.match(s, /export const ayinYili = \(yil: number, m: number\) => \(m >= 8 \? yil : yil \+ 1\)/);
});

test('Excel: Temmuz/Ağustos sayfaları tanınır, yaz tatili günleri ve taşan bitiş reddedilir', () => {
  assert.equal(sayfaAyi('TEMMUZ'), 7);
  assert.equal(sayfaAyi('Ağustos 2026'), 8);
  const e = oku('lib/akademikTakvimExcel.ts');
  assert.match(e, /\(dm === 7 && d\.getDate\(\) > 14\) \|\| \(dm === 8 && d\.getDate\(\) < 15\)/);
  assert.match(e, /Bitiş yaz tatilinde/);
});

test('ay şeridi ve liste Ağustos/Temmuzu yalnız gerekince gösterir', () => {
  const s = oku('components/Teacher/AkademikTakvim.tsx');
  assert.match(s, /seritAylari = \[\.\.\.\(yazAyiVar\(8\) \? \[8\] : \[\]\), \.\.\.OKUL_AYLARI, \.\.\.\(yazAyiVar\(7\) \? \[7\] : \[\]\)\]/);
  assert.match(s, /\{ayinYili\(yil, m\)\} · \{liste\.length\} etkinlik/);
});
