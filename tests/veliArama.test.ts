import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aramaOzeti,
  aramaSirala,
  aySonunaGun,
  gelecekPazartesi,
  gorusulenSecenekleri,
  gunEkle,
  gunYazi,
  kayitZamani,
  satirDurumu,
  telBaglantisi,
  telKisa,
  kisaDurumYazi,
  gorusmeKonuAd,
  veliRenk,
  veliRenkSinif,
  type AramaKaydi,
  type AramaOgrenci,
  ayKaydir,
  donemAraligi,
  donemBul,
  sonrakiAranacak,
} from '../src/lib/veliArama';

// Aşama 408: aylık veli araması — satır durumu, özet, sıralama, numara ve tarih yardımcıları
const kayit = (k: Partial<AramaKaydi>): AramaKaydi => ({
  id: k.id || Math.random().toString(36).slice(2),
  student_id: 's',
  class_id: 'c',
  ay: '2026-11-01',
  durum: 'gorusuldu',
  gorusulen: 'Anne',
  veli_sira: 0,
  notu: '',
  tekrar_tarihi: null,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  duzeltilir: false,
  yonlendirme: [],
  ...k,
});
const ogr = (id: string, no: string, kayitlar: AramaKaydi[], class_id = 'c8A'): AramaOgrenci => ({ id, ad: id, no, class_id, veliler: [], kayitlar });
const BUGUN = '2026-11-30';

test('satır durumu: bir kez görüşülünce ay tamam; görüşülemedi tekrar gününe göre', () => {
  assert.equal(satirDurumu(ogr('a', '1', []), BUGUN).tur, 'aranmadi');
  assert.equal(satirDurumu(ogr('a', '1', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: '2026-11-30' })]), BUGUN).tur, 'tekrar_bugun');
  assert.equal(satirDurumu(ogr('a', '1', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: '2026-11-28' })]), BUGUN).tur, 'tekrar_bugun', 'günü geçmiş de bugün sayılır');
  assert.equal(satirDurumu(ogr('a', '1', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: '2026-12-02' })]), BUGUN).tur, 'tekrar');
  // önce görüşüldü, sonra görüşülemedi kaydı girilse de ay tamamdır
  const iki = ogr('a', '1', [kayit({ id: 'g', durum: 'gorusuldu' }), kayit({ id: 'n', durum: 'gorusulemedi', tekrar_tarihi: '2026-12-02' })]);
  assert.deepEqual([satirDurumu(iki, BUGUN).tur, satirDurumu(iki, BUGUN).son?.id], ['gorusuldu', 'g']);
});

test('özet ve sıralama: önce bugün aranacaklar, sonra aranmayanlar; sınıf sırası korunur', () => {
  const list = [
    ogr('gor', '5', [kayit({})]),
    ogr('yarin', '4', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: '2026-12-01' })]),
    ogr('aranmadi2', '12', []),
    ogr('aranmadi1', '3', []),
    ogr('bugun', '9', [kayit({ durum: 'gorusulemedi', tekrar_tarihi: BUGUN })]),
    ogr('b-sinifi', '1', [], 'c8B'),
  ];
  assert.deepEqual(aramaOzeti(list, BUGUN), { toplam: 6, gorusuldu: 1, gorusulemedi: 2, aranmadi: 3, bugun: 1 });
  assert.deepEqual(
    aramaSirala(list, BUGUN, ['c8A', 'c8B']).map((o) => o.id),
    ['bugun', 'aranmadi1', 'aranmadi2', 'yarin', 'gor', 'b-sinifi']
  );
});

test('telefon: tel: bağlantısı +90 ile; ekranda kısaltılmış', () => {
  assert.equal(telBaglantisi('0532 111 22 18'), 'tel:+905321112218');
  assert.equal(telBaglantisi('5321112218'), 'tel:+905321112218');
  assert.equal(telBaglantisi('+90 532 111 22 18'), 'tel:+905321112218');
  assert.equal(telBaglantisi('905321112218'), 'tel:+905321112218');
  assert.equal(telBaglantisi(''), '');
  assert.equal(telBaglantisi('12'), '');
  assert.equal(telKisa('05321112218'), '0532 ••• •• 18');
  assert.equal(telKisa('+905321112218'), '0532 ••• •• 18');
});

test('tarih yardımcıları (Türkiye saati)', () => {
  assert.equal(gunEkle('2026-11-30', 1), '2026-12-01');
  assert.equal(gunEkle('2026-12-31', 1), '2027-01-01');
  assert.equal(gelecekPazartesi('2026-11-30'), '2026-12-07', 'pazartesi gününde bir sonraki pazartesi');
  assert.equal(gelecekPazartesi('2026-12-03'), '2026-12-07');
  assert.equal(gunYazi('2026-12-01'), '1 Aralık Salı');
  assert.equal(aySonunaGun('2026-11-30'), 0);
  assert.equal(aySonunaGun('2026-02-01'), 27);
  assert.equal(kayitZamani('2026-11-30T11:32:00Z'), '30 Kas 14:32');
});

test('kiminle görüşüldü seçenekleri: kayıtlı veliler önce, tekrar yok, en sonda Diğer', () => {
  assert.deepEqual(
    gorusulenSecenekleri([
      { sira: 0, yakinlik: 'Dede', ad: '', tel: '' },
      { sira: 1, yakinlik: 'anne', ad: '', tel: '' },
    ]),
    ['Dede', 'anne', 'Baba', 'Bakıcı', 'Vasi', 'Diğer']
  );
});

// Aşama 409: görünümler, oran, kısa ad
import { kisaAd, oran, veliGorunumleri, type VeliOzet } from '../src/lib/veliArama';
test('409: görünümler özetten, oran ve kısa ad', () => {
  const bos: VeliOzet = { ay: '2026-11-01', bugun: BUGUN, ogretmen: null, idare: null, gelen: null, hedefler: [] };
  assert.deepEqual(veliGorunumleri(null), []);
  assert.deepEqual(veliGorunumleri(bos), []);
  const ogr = { siniflar: '8/A', toplam: 2, gorusuldu: 1, gorusulemedi: 0, aranmadi: 1, bugun_tekrar: 0 };
  assert.deepEqual(veliGorunumleri({ ...bos, ogretmen: ogr }), ['sinifim']);
  assert.deepEqual(veliGorunumleri({ ...bos, hedefler: ['rehberlik'], gelen: { yeni: 0, son: 0, liste: [] } }), ['gelen']);
  assert.deepEqual(veliGorunumleri({ ...bos, ogretmen: ogr, idare: { toplam: 3, gorusuldu: 1, sinif: 1, geride: [] }, hedefler: ['idare'] }), ['sinifim', 'okul', 'gelen']);
  assert.equal(oran(1, 3), 33);
  assert.equal(oran(0, 0), 0);
  assert.equal(kisaAd('Gamze Aksoy'), 'G. Aksoy');
  assert.equal(kisaAd('Ayşe Nur Demir'), 'A. Nur Demir');
  assert.equal(kisaAd('Tek'), 'Tek');
});

// Aşama 410: saat kuralı (sql/410 veli_saat_acik ile aynı) ve yazı yardımcıları
import { basHarf, molaNotu, ogleArasiyla, saatAcik, saatAraligi, toplantiGunu } from '../src/lib/veliRandevu';
test('414: saat açılma kuralı (09–13 hepsi açık, 39. randevuda 13:00, ek saat dolunca sıradaki)', () => {
  const ac = (d: number[]) => d.map((_, i) => saatAcik(d, 10, 4, i));
  assert.deepEqual(ac([0, 0, 0, 0, 0, 0]), [true, true, true, true, false, false], 'başta 4 saat açık, ek saatler kapalı');
  assert.deepEqual(ac([10, 10, 10, 8, 0, 0]), [false, false, false, true, false, false], '38 randevuda 13:00 kapalı');
  assert.deepEqual(ac([10, 10, 10, 9, 0, 0]), [false, false, false, true, true, false], '39. randevuda 13:00 açılır');
  assert.deepEqual(ac([10, 9, 10, 10, 0, 0]), [false, true, false, false, true, false], '39 farklı saatlere dağılmış olsa da');
  assert.deepEqual(ac([10, 10, 10, 10, 9, 0]), [false, false, false, false, true, false], '13:00 dolmadan 14:00 kapalı');
  assert.deepEqual(ac([10, 10, 10, 10, 10, 0]), [false, false, false, false, false, true], '13:00 %100 dolunca 14:00 açılır');
  assert.deepEqual(ac([5, 3, 0, 0, 2, 0]), [true, true, true, true, true, false], 'içinde randevu olan ek saat kapanmaz (iptal sonrası)');
  assert.equal(saatAraligi(9), '09:00 – 10:00');
  assert.equal(toplantiGunu('2026-12-12'), '12 Aralık Cumartesi');
  assert.equal(basHarf('Ahmet Can Yılmaz'), 'A.C.Y.');
  assert.equal(basHarf('ilknur ışık'), 'İ.I.');
});

// Aşama 411: hatırlatma metni ekranda ve sunucuda aynı; saat eki
import * as sunucu from '../api/_veli.js';
import { randevuDavetMetni, randevuHatirlatmaMetni, saatEki, whatsappUrl } from '../src/lib/veliRandevu';
test('411: saat eki ve hazır metin (ekran = sunucu)', () => {
  assert.deepEqual([9, 10, 11, 12, 13, 14, 16, 19, 20, 8].map(saatEki), ['da', 'da', 'de', 'de', 'te', 'te', 'da', 'da', 'de', 'de']);
  for (let h = 6; h <= 22; h++) {
    assert.equal(saatEki(h), sunucu.saatEki(h), `saat ${h}`);
    assert.equal(randevuHatirlatmaMetni('2026-12-12', h), sunucu.randevuHatirlatmaMetni('2026-12-12', h));
  }
  assert.equal(randevuDavetMetni('2026-12-12'), sunucu.randevuDavetMetni('2026-12-12'));
  assert.equal(
    randevuHatirlatmaMetni('2026-12-12', 10),
    "Değerli velimiz, 12 Aralık Cumartesi günü saat 10:00'da aldığınız veli toplantısı randevusunu hatırlatmak isteriz."
  );
  assert.ok(!/Ahmet|puan/i.test(randevuHatirlatmaMetni('2026-12-12', 9)));
  assert.match(whatsappUrl('0532 111 22 18', 'a b'), /^https:\/\/api\.whatsapp\.com\/send\?phone=905321112218&text=a%20b$/);
  assert.match(whatsappUrl('', 'x'), /send\?text=x$/);
});

// Aşama 411: SMS metinleri tek parça (en çok 160 karakter, Türkçe karaktersiz, öğrenci adı yok)
test('411: SMS metinleri 160 karakteri aşmaz', () => {
  const url = 'https://www.biliredu.com/?randevu=J06OAlSTTwyYexonY2PGOQ.ARFe6XGD6C7WWi0RDtv5FG';
  const gunler = ['2026-12-12', '2027-08-28', '2027-01-06', '2027-02-25', '2027-11-24'];
  for (const g of gunler) {
    const d = sunucu.randevuDavetSms(g, url, '2026-12-11T16:00:00Z');
    assert.ok(d.length <= 160, `${d.length}: ${d}`);
    assert.ok(/^[\x20-\x7E]+$/.test(d), d);
    for (let h = 8; h <= 20; h++) {
      const m = sunucu.randevuHatirlatmaSms(g, h);
      assert.ok(m.length <= 160, `${m.length}: ${m}`);
      assert.ok(/^[\x20-\x7E]+$/.test(m), m);
    }
  }
  assert.equal(sunucu.randevuDavetSms('2026-12-12', url, '2026-12-11T16:00:00Z'), `Veli toplantisi 12 Aralik Cumartesi. Saat secin: ${url} Son gun 11 Aralik 19:00`);
  assert.equal(sunucu.randevuHatirlatmaSms('2026-12-12', 11), "Degerli velimiz, 12 Aralik Cumartesi gunu saat 11:00'de aldiginiz veli toplantisi randevusunu hatirlatmak isteriz.");
});
import { randevuDavetSms, randevuHatirlatmaSms } from '../src/lib/veliRandevu';
test('411: SMS önizlemesi sunucuyla aynı', () => {
  const url = 'https://www.biliredu.com/?randevu=J06OAlSTTwyYexonY2PGOQ.ARFe6XGD6C7WWi0RDtv5FG';
  assert.equal(randevuDavetSms('2026-12-12', url, '2026-12-11T16:00:00Z'), sunucu.randevuDavetSms('2026-12-12', url, '2026-12-11T16:00:00Z'));
  for (let h = 8; h <= 20; h++) assert.equal(randevuHatirlatmaSms('2027-08-28', h), sunucu.randevuHatirlatmaSms('2027-08-28', h));
});

// Aşama 413: rapor tabloları ve PDF (baytlarıyla)
import { raporPdf, raporTablolari, type RaporOzet } from '../src/lib/veliRapor';
const RAPOR: RaporOzet = {
  toplanti: { ad: '1. Dönem Veli Toplantısı', tarih: '2026-12-12', bas_saat: 9, bit_saat: 13, kapasite: 10, durum: 'acik' },
  idare: true,
  siniflar: [
    { id: 'a', ad: '8/A', ogrenci: 26, davet: 24, randevu: 20, gelen: 15, saatler: [10, 8, 2, 0], gelmeyen: [{ ad: 'Elif Demir', no: '1054', saat: 9 }] },
    { id: 'b', ad: '8/B', ogrenci: 28, davet: 28, randevu: 25, gelen: 25, saatler: [10, 10, 5, 0], gelmeyen: [] },
  ],
  ogretmenler: [{ ad: 'Ayşe Öğretmen', gorusme: 12, notlu: 9, aktarilan: 2, bitti_at: '2026-12-12T10:05:00Z' }],
};
test('413: rapor toplamları, saat dağılımı ve PDF', async () => {
  const t = raporTablolari(RAPOR, [{ ogrenci: 'Ahmet Can Yılmaz', no: '1051', sinif: '8/A', ogretmen: 'Ayşe Öğretmen', gorusulen: 'Anne', notu: 'Üslü sayılarda zorlanıyor.', zaman: '2026-12-12T07:10:00Z', aktarilan: ['rehberlik'] }]);
  assert.deepEqual(t.sinifBaslik.slice(-4), ['09:00', '10:00', '11:00', '12:00']);
  assert.deepEqual(t.sinifSatir.at(-1), ['Toplam', '54', '52', '45', '40', '%89', '20', '18', '7', '0']);
  assert.deepEqual(t.gelmeyenSatir, [['8/A', '1054', 'Elif Demir', '09:00']]);
  assert.equal(t.notSatir[0][6], 'Rehberlik');
  assert.equal(t.notSatir[0][5], '');
  assert.equal(t.ogretmenSatir[0][4], 'Bitti 13:05');
  const pdf = (await raporPdf(RAPOR, [], 'Örnek Ortaokulu', '')) as ArrayBuffer;
  assert.ok(pdf && pdf.byteLength > 5000, 'PDF üretildi');
  assert.equal(new TextDecoder().decode(new Uint8Array(pdf).slice(0, 5)), '%PDF-');
});

// Aşama 414: rapor ek saat sütunu yalnız randevu varsa; memnuniyet tablosu; konu yazısı
import { konuYazi } from '../src/lib/veliRapor';
test('414: rapor ek saat ve memnuniyet', () => {
  const o: RaporOzet = {
    ...RAPOR,
    toplanti: { ...RAPOR.toplanti, son_saat: 18 },
    siniflar: [
      { ...RAPOR.siniflar[0], saatler: [10, 10, 10, 9, 3, 0, 0, 0, 0] },
      { ...RAPOR.siniflar[1], saatler: [10, 10, 5, 0, 0, 0, 0, 0, 0] },
    ],
    memnuniyet: { egitim: { memnun: 4, sikayet: 0 }, idare: { memnun: 1, sikayet: 0 }, yemek: { memnun: 0, sikayet: 2 }, servis: { memnun: 0, sikayet: 3 }, degerler: { memnun: 2, sikayet: 0 } },
  };
  const t = raporTablolari(o, [{ ogrenci: 'A', no: '1', sinif: '8/A', ogretmen: 'Ö', gorusulen: 'Anne', notu: 'x', zaman: '', aktarilan: [], memnun: ['egitim'], sikayet: ['servis', 'yemek'] }]);
  assert.deepEqual(t.sinifBaslik.slice(6), ['09:00', '10:00', '11:00', '12:00', '13:00'], 'boş ek saatler sütun olmaz');
  assert.deepEqual(t.sinifSatir.at(-1)!.slice(6), ['20', '20', '15', '9', '3']);
  assert.deepEqual(t.memnuniyetSatir[3], ['Servis', '0', '3']);
  assert.equal(t.notSatir[0][5], 'Memnun: Eğitim · Şikâyet: Servis, Yemekler');
  assert.equal(konuYazi([], []), '');
});

// Aşama 414: satır rengi — kız turuncu, erkek yeşil, iş bitince gri; cinsiyet yoksa renk yok
test('414 veli satır rengi', () => {
  assert.equal(veliRenk('K', false), 'kiz');
  assert.equal(veliRenk('E', false), 'erkek');
  assert.equal(veliRenk(null, false), '');
  assert.equal(veliRenk(undefined, false), '');
  assert.equal(veliRenk('K', true), 'tamam');
  assert.equal(veliRenk(null, true), 'tamam');
  assert.equal(veliRenkSinif('E', false), 'veli-satir veli-erkek');
  assert.equal(veliRenkSinif(null, false), '');
});

test('414 öğretmen hatırlatma metni (Mustafa, aynen) ve tek SMS', async () => {
  // @ts-expect-error: sunucu modülü (js)
  const m = await import('../api/_veli.js');
  assert.equal(m.OGRETMEN_HATIRLATMA_TR, 'Değerli öğretmenim, veli toplantısı için hatırlatma mesajı göndermeniz rica olunur. Okul Yönetimi');
  const sms = m.ogretmenHatirlatmaSms();
  assert.ok(sms.length <= 160);
  assert.ok(/^[\x20-\x7E]+$/.test(sms));
});

// Aşama 451: randevu bağlantısı önizlemesi — gönderen kurumun adı/logosu, öğrenci adı yok, dizine alınmaz
test('451 randevu önizleme sayfası', async () => {
  // @ts-expect-error: sunucu modülü (js)
  const m = await import('../api/_veli.js');
  const h: string = m.randevuOnizlemeSayfasi({ kurum: 'İsabet <Koleji>', gun: '12 Aralık Cumartesi', logoUrl: 'https://www.biliredu.com/api/mail?logo=k1&v=ab', hedef: '/?randevu=AAA.BBB', adres: 'https://www.biliredu.com/r/AAA.BBB' });
  assert.ok(h.includes('<title>İsabet &lt;Koleji&gt; · Veli toplantısı randevusu</title>'));
  assert.ok(h.includes('property="og:site_name" content="İsabet &lt;Koleji&gt;"'));
  assert.ok(h.includes('property="og:image" content="https://www.biliredu.com/api/mail?logo=k1&amp;v=ab"'));
  assert.ok(h.includes('12 Aralık Cumartesi veli toplantısı için randevu saatinizi seçin.'));
  assert.ok(h.includes('name="robots" content="noindex, nofollow"'));
  assert.ok(h.includes('http-equiv="refresh" content="0;url=/?randevu=AAA.BBB"'));
  assert.ok(!h.includes('<script'));
  const bos: string = m.randevuOnizlemeSayfasi({ kurum: '', gun: '', logoUrl: '', hedef: '/?randevu=x', adres: '' });
  assert.ok(bos.includes('<title>biliredu · Veli toplantısı randevusu</title>') && !bos.includes('og:image'));
});

// Aşama 474: "Takvime ekle" dosyası — Türkiye saati doğru, satırlar ≤75 bayt, öğrenci adı yok
test('474 randevu takvim dosyası', async () => {
  // @ts-expect-error: sunucu modülü (js)
  const m = await import('../api/_veli.js');
  const s: string = m.randevuIcs({ uid: 'u1', kurum: 'Okul; A, B', toplanti: 'Veli Toplantısı', tarih: '2026-12-12', saat: 10, sinif: '7/A', url: 'https://www.biliredu.com/r/x' });
  assert.ok(s.includes('DTSTART:20261212T070000Z') && s.includes('DTEND:20261212T080000Z'));
  assert.ok(s.includes(String.raw`SUMMARY:Okul\; A\, B`));
  assert.ok(s.includes('TRIGGER:-PT1H'));
  assert.ok(s.split('\r\n').every((l: string) => Buffer.byteLength(l) <= 75));
  assert.ok(s.endsWith('END:VCALENDAR\r\n'));
});

// Aşama 475: kısa durum satırı ve konu adları
test('475 kısa durum ve konu adı', () => {
  assert.equal(kisaDurumYazi(null), '');
  assert.equal(kisaDurumYazi({}), '');
  assert.equal(kisaDurumYazi({ devamsiz: 0, odev_eksik: 2 }), 'devamsızlık yok · 2 ödev teslim edilmedi');
  assert.equal(kisaDurumYazi({ devamsiz: 4, deneme: { ad: 'D1', net: 62.75 } }), '4 derste yok · son deneme 62,75 net');
  assert.equal(gorusmeKonuAd('olumlu'), 'Olumlu bildirim');
  assert.equal(gorusmeKonuAd('xyz'), 'xyz');
});

// Aşama 477: öğle arası — kural, satır yeri, veli notu, tek SMS
test('477 öğle arası kuralı', () => {
  // mola yoksa 414 kuralı
  assert.equal(saatAcik([10, 10, 10, 9, 0, 0], 10, 4, 4, null), true);
  // 13:00 (sıra 4) öğle arası: kapalı; 39. randevuda 14:00 (sıra 5) açılır
  assert.equal(saatAcik([10, 10, 10, 9, 0, 0], 10, 4, 4, 4), false);
  assert.equal(saatAcik([10, 10, 10, 9, 0, 0], 10, 4, 5, 4), true);
  assert.equal(saatAcik([10, 10, 10, 8, 0, 0], 10, 4, 5, 4), false);
  // 14 dolunca 15 (öğle arası atlanmaz, önceki 14)
  assert.equal(saatAcik([10, 10, 10, 10, 0, 10, 0], 10, 4, 6, 4), true);
  // 12:00 (sıra 3) öğle arası: taban 3 saat, 29. randevuda 13:00 (sıra 4)
  assert.equal(saatAcik([10, 10, 9, 0, 0], 10, 4, 4, 3), true);
  assert.equal(saatAcik([10, 10, 8, 0, 0], 10, 4, 4, 3), false);
  assert.equal(saatAcik([0, 0, 0, 0, 0], 10, 4, 3, 3), false);
});
test('477 öğle arası satırı ve not', () => {
  const s = [{ saat: 9 }, { saat: 10 }, { saat: 11 }, { saat: 12 }];
  assert.deepEqual(ogleArasiyla(s, 13).map((x) => ('ogle' in x ? 'ogle' : x.saat)), [9, 10, 11, 12]);
  assert.deepEqual(ogleArasiyla([...s, { saat: 14 }], 13).map((x) => ('ogle' in x ? 'ogle' : x.saat)), [9, 10, 11, 12, 'ogle', 14]);
  assert.deepEqual(ogleArasiyla([...s, { saat: 13 }], 12).map((x) => ('ogle' in x ? 'ogle' : x.saat)), [9, 10, 11, 'ogle', 13]);
  assert.equal(molaNotu(12, 13), "Öğretmenlerimiz saat 13:00'te öğle arasına çıkacaktır; toplantıya tam saatinde gelmenizi rica ederiz.");
  assert.equal(molaNotu(11, 12), "Öğretmenlerimiz saat 12:00'de öğle arasına çıkacaktır; toplantıya tam saatinde gelmenizi rica ederiz.");
  assert.equal(molaNotu(11, 13), '');
  assert.equal(molaNotu(12, null), '');
});
test('477 hatırlatma SMS öğle arası notuyla tek SMS', async () => {
  // @ts-expect-error: sunucu modülü (js)
  const m = await import('../api/_veli.js');
  let enUzun = 0;
  for (let g = 0; g < 366; g++) {
    const d = new Date(Date.UTC(2026, 0, 1 + g)).toISOString().slice(0, 10);
    enUzun = Math.max(enUzun, m.randevuHatirlatmaSms(d, 12, 13).length, m.randevuHatirlatmaSms(d, 11, 12).length);
  }
  assert.ok(enUzun <= 160, `en uzun ${enUzun}`);
  assert.equal(m.molaNotuTr(12, 13), "Öğretmenlerimiz saat 13:00'te öğle arasına çıkacaktır; toplantıya tam saatinde gelmenizi rica ederiz.");
});

// Aşama 621: Kaydet ve sıradaki · ay gezinmesi · dönem
test('sıradaki: bu öğrenciden sonraki ilk aranacak; görüşülenler atlanır; sonda başa döner', () => {
  const l = [ogr('a', '1', []), ogr('b', '2', [kayit({ durum: 'gorusuldu' })]), ogr('c', '3', []), ogr('d', '4', [])];
  assert.equal(sonrakiAranacak(l, 'a', BUGUN)?.id, 'c');
  assert.equal(sonrakiAranacak(l, 'd', BUGUN)?.id, 'a');
  assert.equal(sonrakiAranacak([ogr('a', '1', []), ogr('b', '2', [kayit({})])], 'a', BUGUN), null);
  assert.equal(sonrakiAranacak(l, 'yok', BUGUN)?.id, 'a');
});
test('ay kaydırma yıl sınırını geçer', () => {
  assert.equal(ayKaydir('2026-01-01', -1), '2025-12-01');
  assert.equal(ayKaydir('2026-12-01', 1), '2027-01-01');
  assert.equal(ayKaydir('2026-12-01', -11), '2026-01-01');
});
test('dönem: Eylül–Ocak 1. dönem, Şubat–Ağustos 2. dönem', () => {
  assert.deepEqual(donemBul('2026-11-14'), { yil: 2026, donem: 1 });
  assert.deepEqual(donemBul('2027-01-20'), { yil: 2026, donem: 1 });
  assert.deepEqual(donemBul('2027-04-10'), { yil: 2026, donem: 2 });
  assert.deepEqual(donemBul('2027-08-31'), { yil: 2026, donem: 2 });
  assert.deepEqual(donemAraligi(2026, 1), { bas: '2026-09-01', bit: '2027-01-31' });
  assert.deepEqual(donemAraligi(2026, 2), { bas: '2027-02-01', bit: '2027-08-31' });
});
