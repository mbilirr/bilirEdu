import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — sunucu dosyası düz JavaScript
import { bildirimAdiSec, bildirimPaketi } from '../api/push.js';
import { bildirimMetni, bildirimAdiTemizle } from '../src/lib/bildirimAdi';

// Aşama 746: bildirimin ilk satırı kurumun bildirim adı; eski başlık ve metin altında.
const p = { title: 'ZEYNEP BERİL EYVAZ soru girdi', body: 'Bugün toplam 135 soru: Fen Bilimleri 60.', url: '/#/x', tag: 't' };

test('kurum adı varsa ilk satır o, eski başlık ve metin altında', () => {
  const b = bildirimPaketi(p, 'İSABETANT');
  assert.equal(b.title, 'İSABETANT');
  assert.equal(b.body, 'ZEYNEP BERİL EYVAZ soru girdi\nBugün toplam 135 soru: Fen Bilimleri 60.');
  assert.equal(b.url, '/#/x');
  assert.equal(b.tag, 't');
});

test('kurum adı yoksa (kurumsuz, okunamadı) eski biçim aynen', () => {
  assert.deepEqual(bildirimPaketi(p, ''), { title: p.title, body: p.body, url: '/#/x', tag: 't' });
  assert.deepEqual(bildirimPaketi({ title: 'A' }, ''), { title: 'A', body: '', url: '/', tag: undefined });
});

test('metni boş bildirimde yalnız eski başlık alta iner', () => {
  assert.equal(bildirimPaketi({ title: 'Yeni ödev' }, 'fenciBilir').body, 'Yeni ödev');
});

test('bildirim adı seçimi: ad > kurum adı; bireysel hesapta ad yoksa eski biçim', () => {
  assert.equal(bildirimAdiSec({ name: 'İSABET ORTAOKULU', tur: 'kurum', bildirim_adi: 'İSABETANT' }), 'İSABETANT');
  assert.equal(bildirimAdiSec({ name: 'İSABET ORTAOKULU', tur: 'kurum', bildirim_adi: null }), 'İSABET ORTAOKULU');
  assert.equal(bildirimAdiSec({ name: 'İSABET ORTAOKULU', tur: 'kurum' }), 'İSABET ORTAOKULU'); // 746 SQL'i yoksa
  assert.equal(bildirimAdiSec({ name: 'Mustafa Bilir', tur: 'bireysel', bildirim_adi: null }), '');
  assert.equal(bildirimAdiSec({ name: 'Mustafa Bilir', tur: 'bireysel', bildirim_adi: 'fenciBilir' }), 'fenciBilir');
});

test('istemci (sitede açıkken) ve sunucu aynı biçimi üretir', () => {
  for (const ad of ['', 'İSABETANT']) {
    const s = bildirimPaketi(p, ad);
    const i = bildirimMetni(p.title, p.body, ad);
    assert.deepEqual({ title: i.title, body: i.body }, { title: s.title, body: s.body });
  }
});

test('ad temizliği: boşluklar tek, baş ve son boşluksuz', () => {
  assert.equal(bildirimAdiTemizle('  İSABET   ANT '), 'İSABET ANT');
  assert.equal(bildirimAdiTemizle(''), '');
});
