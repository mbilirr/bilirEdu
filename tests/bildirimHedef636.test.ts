import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import { bildirimAdresi } from '../api/push.js';
import { bildirimAcCoz } from '../src/lib/bildirimAdres';

// Aşama 636: bildirim adresi sunucuda yazılır, istemcide süzülerek okunur (ağ yok).
const coz = (adres: string) => {
  const u = new URL(adres, 'https://www.biliredu.com');
  return { hash: u.hash, ac: bildirimAcCoz(u.searchParams.get('ac')) };
};

test('bölüm adresi: ac yoksa eski biçim aynen', () => {
  assert.equal(bildirimAdresi('#/teacher/etuts'), '/#/teacher/etuts');
  assert.deepEqual(coz(bildirimAdresi('#/student/homework')), { hash: '#/student/homework', ac: { ui: [], odak: null } });
});

test('alt sayfa ve koçluk dosyası sekmesi gidip gelir', () => {
  const r = coz(bildirimAdresi('#/teacher/students', { ui: { 'students.tab': 'kocluk', 'kocluk.ogrenci': { g: 'g-1', o: 'o-2', s: 'soru' } } }));
  assert.equal(r.hash, '#/teacher/students');
  assert.deepEqual(r.ac.ui, [['students.tab', 'kocluk'], ['kocluk.ogrenci', { g: 'g-1', o: 'o-2', s: 'soru' }]]);
  const t = coz(bildirimAdresi('#/teacher/talepler', { ui: { 'talep.sekme': 'taleplerim' } }));
  assert.deepEqual(t.ac.ui, [['talep.sekme', 'taleplerim']]);
});

test('kayıt odağı: ders yoklaması ve yönetim', () => {
  const d = coz(bildirimAdresi('#/teacher/grades', { odak: { type: 'ders', id: 'c-9|2026-12-08|3' } }));
  assert.deepEqual(d.ac.odak, { type: 'ders', id: 'c-9|2026-12-08|3' });
  const y = coz(bildirimAdresi('#/teacher/user_management', { odak: { type: 'yonetim', id: 'genel' } }));
  assert.deepEqual(y.ac.odak, { type: 'yonetim', id: 'genel' });
});

test('izinsiz anahtar, değer ve bozuk içerik yok sayılır', () => {
  assert.deepEqual(bildirimAcCoz('{bozuk'), { ui: [], odak: null });
  assert.deepEqual(bildirimAcCoz(JSON.stringify({ ui: { 'yonetim.ust': 'kurumlar', 'students.tab': 'teachers', 'etut.view': 'attendance' } })).ui, [['etut.view', 'attendance']]);
  assert.deepEqual(bildirimAcCoz(JSON.stringify({ ui: { 'kocluk.ogrenci': { g: '<x>', o: 'o' } } })).ui, []);
  assert.deepEqual(bildirimAcCoz(JSON.stringify({ ui: { 'kocluk.ogrenci': { g: 'g', o: 'o', s: 'zararli' } } })).ui, [['kocluk.ogrenci', { g: 'g', o: 'o' }]]);
  assert.equal(bildirimAcCoz(JSON.stringify({ odak: { type: 'student', id: 'x' } })).odak, null);
  assert.equal(bildirimAcCoz(JSON.stringify({ odak: { type: 'ders', id: 'c|yarın|1' } })).odak, null);
  assert.deepEqual(bildirimAcCoz('x'.repeat(700)), { ui: [], odak: null });
});
