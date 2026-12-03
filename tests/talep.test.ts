// Aşama 456: talep yardımcıları (WhatsApp numarası, birim mesajı, kısa ad, sonraki adım)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DURUM_AD, DURUM_TON, RED_GEREKCE_MIN, beklemeYazi, birimMesaji, sonrakiAdim, talepKisaAd, whatsappNumara, type Talep } from '../src/lib/talep';

const temel: Talep = {
  id: 'x', tur: 'satin_alma', baslik: 'Laboratuvar malzemesi', aciklama: '', yer: '', tarih: null,
  urunler: [{ ad: 'Beher', adet: 10, not: '250 ml' }], eden_ad: 'Ayşe Yılmaz', zumre: 'Fen Bilimleri', alici_ad: 'Ali Veli', alici_id: 'u1', bekleme_gun: null,
  durum: 'onaylandi', karar_ad: 'Ali Veli', karar_notu: '', karar_at: null, birim_at: null, birim_kanal: '', tamam_ad: '', tamam_at: null,
  created_at: '2026-12-02T08:00:00Z', benim: false, karar_verebilir: false, tamamlanabilir: true,
};

test('whatsappNumara: Türkiye numaraları uluslararası biçime çevrilir', () => {
  assert.equal(whatsappNumara('0532 123 45 67'), '905321234567');
  assert.equal(whatsappNumara('5321234567'), '905321234567');
  assert.equal(whatsappNumara('+90 532 123 45 67'), '905321234567');
  assert.equal(whatsappNumara('123'), '');
  assert.equal(whatsappNumara(''), '');
});

test('birimMesaji: zümre, öğretmen, ürünler ve onaylayan yazılır', () => {
  const m = birimMesaji(temel, 'Örnek Koleji', 'Ali Veli');
  assert.match(m, /Örnek Koleji Fen Bilimleri zümresinden Ayşe Yılmaz öğretmenimizin ihtiyacı olan/);
  assert.match(m, /10 adet Beher \(250 ml\)/);
  assert.match(m, /Onaylayan: Ali Veli/);
  assert.match(birimMesaji({ ...temel, tur: 'ariza', urunler: [], yer: '8/A' }, '', 'Ali Veli'), /arızanın giderilmesi rica olunur[\s\S]*Yer: 8\/A/);
});

test('talepKisaAd ve sonrakiAdim', () => {
  assert.equal(talepKisaAd('Ayşe Yılmaz'), 'Ayşe Y.');
  assert.equal(talepKisaAd('Ayşe'), 'Ayşe');
  assert.equal(sonrakiAdim(temel), 'Birime henüz iletilmedi');
  assert.equal(sonrakiAdim({ ...temel, birim_at: '2026-12-02T09:00:00Z' }), 'Birime iletildi · alım bekleniyor');
  assert.equal(sonrakiAdim({ ...temel, durum: 'tamamlandi' }), 'Ürünler alındı');
  assert.equal(sonrakiAdim({ ...temel, tur: 'gezi' }), 'Onaylandı');
});

// Aşama 485: geri çekilen talep her ekranda "Geri çekildi" olarak görünür, birime gitmiş gibi yazılmaz
test('iptal durumu: ad, rozet ve sonraki adım', () => {
  const iptal: Talep = { ...temel, durum: 'iptal', tamamlanabilir: false };
  assert.equal(DURUM_AD.iptal, 'Geri çekildi');
  assert.ok(DURUM_TON.iptal);
  assert.equal(sonrakiAdim(iptal), 'Talep eden geri çekti');
  assert.equal(sonrakiAdim({ ...iptal, tur: 'ariza' }), 'Talep eden geri çekti');
  assert.equal(RED_GEREKCE_MIN, 3);
});

// Aşama 486: bekleme rozeti 3 iş gününden itibaren görünür
test('beklemeYazi: 3 iş gününden önce boş, sonra gün sayısı', () => {
  assert.equal(beklemeYazi(null), '');
  assert.equal(beklemeYazi(undefined), '');
  assert.equal(beklemeYazi(2), '');
  assert.equal(beklemeYazi(3), '3 gündür bekliyor');
  assert.equal(beklemeYazi(12), '12 gündür bekliyor');
});
