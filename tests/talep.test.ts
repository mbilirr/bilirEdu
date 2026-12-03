// Aşama 456: talep yardımcıları (WhatsApp numarası, birim mesajı, kısa ad, sonraki adım)
import test from 'node:test';
import assert from 'node:assert/strict';
import { TALEP_EK, ekDepoAdi, ekTipiUygun } from '../src/lib/talepEk';
import { raporAraligi, raporHtml, raporSayfalari, varsayilanAralik, type TalepRapor } from '../src/lib/talepRapor';
import { DURUM_AD, DURUM_TON, GEZI_NOTU, NOT_SINIR, RED_GEREKCE_MIN, YER_LISTE, yerListesiCoz, beklemeYazi, geziUyari, birimMesaji, sonrakiAdim, talepKisaAd, whatsappNumara, type Talep } from '../src/lib/talep';

const temel: Talep = {
  id: 'x', tur: 'satin_alma', baslik: 'Laboratuvar malzemesi', aciklama: '', yer: '', tarih: null,
  urunler: [{ ad: 'Beher', adet: 10, not: '250 ml' }], eden_ad: 'Ayşe Yılmaz', zumre: 'Fen Bilimleri', alici_ad: 'Ali Veli', alici_id: 'u1', notlar: [], bilgi_bekliyor: false, teslim_at: null, bekleme_gun: null, oncelik: 'normal', ekler: [],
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

// Aşama 487: ek kuralları (sql/487 ile aynı sınırlar) ve depo adı
test('ek: tür ve sınır kuralları', () => {
  assert.equal(TALEP_EK.en, 3);
  assert.equal(TALEP_EK.boyut, 5 * 1024 * 1024);
  assert.ok(ekTipiUygun('image/jpeg') && ekTipiUygun('application/pdf') && ekTipiUygun('image/heic'));
  assert.ok(!ekTipiUygun('application/x-msdownload') && !ekTipiUygun('video/mp4') && !ekTipiUygun(''));
});

test('ekDepoAdi: Türkçe karakter, boşluk ve uzantı', () => {
  assert.equal(ekDepoAdi('Kırık Sıra Fotoğrafı.PNG', 'image/png'), 'Kirik_Sira_Fotografi.png');
  assert.equal(ekDepoAdi('teklif (1).pdf', 'application/pdf'), 'teklif_1.pdf');
  assert.equal(ekDepoAdi('IMG_0001.HEIC', 'image/heic'), 'IMG_0001.heic');
  assert.equal(ekDepoAdi('...', 'image/jpeg'), 'dosya.jpg');
  assert.ok(ekDepoAdi('a'.repeat(200) + '.jpg', 'image/jpeg').length <= 44);
});

// Aşama 488: gezi uyarısı, not sınırı, teslim alındı yazısı
test('geziUyari: 15 günden yakın tarihte uyarır', () => {
  assert.equal(geziUyari('2026-12-30', '2026-12-03'), '');
  assert.equal(geziUyari('2026-12-18', '2026-12-03'), '');
  assert.match(geziUyari('2026-12-17', '2026-12-03'), /en az 15 gün önce.*14 gün var/);
  assert.match(geziUyari('2026-12-03', '2026-12-03'), /0 gün var/);
  assert.equal(geziUyari('', '2026-12-03'), '');
  assert.match(GEZI_NOTU, /MEM izni ayrıca/);
  assert.equal(NOT_SINIR.min, 3);
});

test('sonrakiAdim: teslim alınan talep belirtilir', () => {
  assert.equal(sonrakiAdim({ ...temel, durum: 'tamamlandi', teslim_at: '2026-12-03T09:00:00Z' }), 'Ürünler alındı · teslim alındı');
  assert.equal(sonrakiAdim({ ...temel, tur: 'ariza', durum: 'tamamlandi' }), 'Arıza giderildi');
});

// Aşama 489: rapor sayfaları, yazdırma sayfası, varsayılan aralık
const rapor: TalepRapor = {
  bas: '2026-12-01', son: '2026-12-03',
  sayi: { toplam: 5, bekliyor: 1, onaylandi: 1, reddedildi: 1, tamamlandi: 2, iptal: 0 },
  turler: [{ tur: 'ariza', sayi: 3 }, { tur: 'satin_alma', sayi: 2 }],
  ariza: { kapanan: 2, ort_gun: 1.5 },
  acik_ariza: [{ baslik: 'Tahta <b>', yer: '8/A', eden_ad: 'Ayşe Yılmaz', durum: 'onaylandi', acil: true, gun: 4, created_at: '2026-11-29T08:00:00Z' }],
  urunler: [{ ad: 'Kalem', adet: 7, talep: 2 }],
};

test('raporSayfalari: özet, satın alma listesi ve açık arızalar', () => {
  const [ozet, alim, ariza] = raporSayfalari(rapor);
  assert.equal(ozet.ad, 'Özet');
  assert.deepEqual(ozet.satirlar[2], ['Toplam talep', 5]);
  assert.ok(ozet.satirlar.some((r) => r[0] === 'Arıza ortalama kapanma (gün)' && r[1] === 1.5));
  assert.deepEqual(alim.satirlar, [['Ürün', 'Toplam adet', 'Kaç talepte'], ['Kalem', 7, 2]]);
  assert.deepEqual(ariza.satirlar[1], ['Tahta <b>', '8/A', 'Ayşe Yılmaz', 'Onaylandı', 'Evet', 4, '29.11.2026']);
  assert.equal(raporAraligi(rapor), '01.12.2026 – 03.12.2026');
});

test('raporHtml: metin kaçırılır, bölümler yazılır', () => {
  const h = raporHtml(rapor, 'Örnek <Okul>');
  assert.ok(!h.includes('Tahta <b>') && h.includes('Tahta &lt;b&gt;'));
  assert.ok(h.includes('Örnek &lt;Okul&gt;') && h.includes('Kalem') && h.includes('Açık arızalar'));
  assert.ok(raporHtml({ ...rapor, urunler: [], acik_ariza: [] }, '').includes('Kayıt yok.'));
});

test('varsayilanAralik: ay başından bugüne', () => {
  assert.deepEqual(varsayilanAralik('2026-12-03'), { bas: '2026-12-01', son: '2026-12-03' });
});

// Aşama 498: yer listesi metni
test('yerListesiCoz: satırlar sadeleşir, tekrar ve boşluk atılır', () => {
  assert.deepEqual(yerListesiCoz('  8/A \n\nFen   laboratuvarı\r\n8/a\tKütüphane;İdare'), ['8/A', 'Fen laboratuvarı', 'Kütüphane', 'İdare']);
  assert.deepEqual(yerListesiCoz(''), []);
  assert.deepEqual(yerListesiCoz('ıŞık\nIşık'), ['ıŞık'], 'Türkçe harf kuralıyla aynı ad');
  assert.equal(YER_LISTE.en, 300);
});
