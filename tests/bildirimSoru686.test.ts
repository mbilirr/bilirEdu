import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import { soruTakibiAdresi } from '../api/push.js';
import { bildirimAcCoz, soruHedefSec } from '../src/lib/bildirimAdres';

// Aşama 686: "… soru girdi" bildirimi öğrencinin Soru Takibi sayfasını açar (yedek: koçluk dosyası Soru sekmesi).
const coz = (adres: string) => {
  const u = new URL(adres, 'https://www.biliredu.com');
  return { hash: u.hash, ac: bildirimAcCoz(u.searchParams.get('ac')) };
};

test('soru bildirimi adresi: Soru Takibi + öğrenci + koçluk grubu', () => {
  const r = coz(soruTakibiAdresi('o-2', 'g-1'));
  assert.equal(r.hash, '#/teacher/question_tracking');
  assert.deepEqual(r.ac.soru, { o: 'o-2', g: 'g-1' });
  assert.deepEqual(r.ac.ui, []);
  assert.deepEqual(coz(soruTakibiAdresi('o-2')).ac.soru, { o: 'o-2' });
});

test('soru hedefi süzülür', () => {
  assert.equal(bildirimAcCoz(JSON.stringify({ soru: { o: '<x>' } })).soru, undefined);
  assert.deepEqual(bildirimAcCoz(JSON.stringify({ soru: { o: 'o', g: '<x>' } })).soru, { o: 'o' });
  assert.equal(bildirimAcCoz(JSON.stringify({ soru: 'o' })).soru, undefined);
  assert.deepEqual(bildirimAcCoz(JSON.stringify({ ui: {} })), { ui: [], odak: null });
});

test('nereye açılır: Soru Takibi, koçluk dosyası ya da bekle', () => {
  const liste = [{ id: 'a' }, { id: 'o' }];
  assert.equal(soruHedefSec(true, liste, 'o'), 'soru');
  assert.equal(soruHedefSec(true, liste, 'baska-kurum'), 'kocluk');
  assert.equal(soruHedefSec(false, liste, 'o'), 'kocluk');
  assert.equal(soruHedefSec(true, [], 'o'), null);
});
