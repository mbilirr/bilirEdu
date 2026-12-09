// Aşama 640: Başarı Tablosu — görevden / görev dışı soru ayrımı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunGorevOzeti, type GunHedefi } from '../src/utils/targetDays';

const dersHedefi = (g: Record<string, number>, c: Record<string, number>): GunHedefi => {
  const dersler = Object.entries(g).map(([subject, target]) => ({ subject, target, solved: c[subject] || 0 }));
  const goal = dersler.reduce((a, d) => a + d.target, 0);
  const sayilan = dersler.reduce((a, d) => a + Math.min(d.solved, d.target), 0);
  return { goal, sayilan, tamam: goal > 0 && sayilan >= goal, generalRow: null, dersler };
};
const cozum = (c: Record<string, number>) => Object.entries(c).map(([subject, count]) => ({ subject, count }));

test('sayı tamam ama görev eksik (Mustafa örneği: 131 soru, 105/125)', () => {
  const c = { 'Türkçe': 96, 'T.C. İnkılap Tarihi': 35 };
  const o = gunGorevOzeti(dersHedefi({ 'Türkçe': 70, 'T.C. İnkılap Tarihi': 35, Matematik: 20 }, c), cozum(c));
  assert.equal(o.toplam, 131);
  assert.equal(o.gorevden, 105);
  assert.equal(o.ek, 26);
  assert.equal(o.sayiTamam, true);
  assert.equal(o.gorevTamam, false);
  assert.deepEqual(o.eksikDersler, [{ subject: 'Matematik', eksik: 20 }]);
  assert.deepEqual(o.dersler.find((d) => d.subject === 'Türkçe'), { subject: 'Türkçe', count: 96, gorevde: 70, ek: 26, gorevDersi: true });
});

test('görevsiz ders tamamen görev dışı; görev bitince tamam', () => {
  const c = { Matematik: 25, 'İngilizce': 15 };
  const o = gunGorevOzeti(dersHedefi({ Matematik: 25 }, c), cozum(c));
  assert.equal(o.gorevTamam, true);
  assert.equal(o.ek, 15);
  assert.equal(o.dersler.find((d) => d.subject === 'İngilizce')?.gorevDersi, false);
});

test('hedefsiz gün: bütün soru görev dışı', () => {
  const o = gunGorevOzeti({ goal: 0, sayilan: 0, tamam: false, generalRow: null, dersler: [] }, cozum({ 'Türkçe': 40 }), );
  assert.equal(o.gorevden, 0);
  assert.equal(o.ek, 40);
  assert.equal(o.sayiTamam, false);
});

test('aynı ders iki kayıtta: toplanır', () => {
  const o = gunGorevOzeti(dersHedefi({ Matematik: 30 }, { Matematik: 40 }), [{ subject: 'Matematik', count: 25 }, { subject: 'Matematik', count: 15 }]);
  assert.equal(o.dersler.length, 1);
  assert.equal(o.gorevden, 30);
  assert.equal(o.ek, 10);
});
