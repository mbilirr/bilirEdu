// Aşama 779: haftalık planda bütün derslerin rengi birbirinden farklı (tek kaynak lib/dersRenk.ts, Soru Takibi ile ortak)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dersRenk } from '../src/lib/dersRenk';
import { ORTAOKUL_SUBJECTS, LISE_SUBJECTS } from '../src/lib/subjects';

test('Her Ders Türkçe ile aynı renk değil', () => {
  assert.equal(dersRenk('Her Ders'), 'var(--seri-9)');
  assert.notEqual(dersRenk('Her Ders'), dersRenk('Türkçe'));
});

test('LGS dersleri ve Her Ders birbirinden farklı', () => {
  const l = ['Matematik', 'Türkçe', 'Fen Bilimleri', 'T.C. İnkılap Tarihi', 'İngilizce', 'Din Kültürü', 'Her Ders'];
  assert.equal(new Set(l.map(dersRenk)).size, l.length);
});

test('lise ana dersleri birbirinden farklı', () => {
  const l = ['Matematik', 'Geometri', 'Fizik', 'Kimya', 'Biyoloji', 'Türk Dili ve Edebiyatı', 'Tarih', 'Coğrafya', 'Felsefe', 'İngilizce', 'Din Kültürü', 'Her Ders'];
  assert.equal(new Set(l.map(dersRenk)).size, l.length);
});

test('ortaokul LGS renkleri değişmedi', () => {
  assert.equal(dersRenk('Matematik'), 'var(--color-brand)');
  assert.equal(dersRenk('Türkçe'), 'var(--seri-7)');
  assert.equal(dersRenk('Fen Bilimleri'), 'var(--seri-6)');
  assert.ok(ORTAOKUL_SUBJECTS.length > 0 && LISE_SUBJECTS.length > 0);
});
