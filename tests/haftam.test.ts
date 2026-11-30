import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { docxBloklari } from '../src/lib/dersPlani/docx';
import { adimlaraBol, dersPlaniOku, listeBol, type Blok } from '../src/lib/dersPlani/okuyucu';
import { adimMetni, ciktiKisaAd, kilitSoru, kitapSayfalari, sayfaYazi, yanilgilar } from '../src/lib/dersPlani/rehber';
import { dersAnahtari, haftaAraligi, haftaMetinden, haftaNo, haftaYazi, isoGun, pazartesi, planDersi, planDurumu, planHaftasi, planOzeti, sinifDuzeyi, tarihAraligiYazi, temaAdi } from '../src/lib/dersPlani/hafta';

// Aşama 430: Haftam — esnek plan okuyucu, rehber kuralları, hafta ↔ tarih
const p = (metin: string): Blok => ({ tur: 'p', metin });

test('hafta numarası dosya adından ve metinden', () => {
  assert.deepEqual(haftaMetinden('6.sınıf 6.7.hafta.docx'), [6, 7]);
  assert.deepEqual(haftaMetinden('6.sınıf 2. ve 3.hafta planı .docx'), [2, 3]);
  assert.deepEqual(haftaMetinden('5.Sınıf 6.Hafta Plan.docx'), [6]);
  assert.deepEqual(haftaMetinden('7.sınıf 1.hafta plan.docx'), [1]);
  assert.deepEqual(haftaMetinden('Hafta: 12'), [12]);
  assert.deepEqual(haftaMetinden('plan.docx'), []);
});

test('ders adı: plan alanı → dosya adı → kazanım kodu; kısaltmalar', () => {
  const bos = dersPlaniOku([]);
  assert.equal(planDersi(bos, '6.sınıf türkçe 7.hafta.docx'), 'Türkçe');
  assert.equal(planDersi(bos, '7 SINIF MATEMATIK 3 HAFTA.docx'), 'Matematik');
  assert.equal(planDersi(bos, '8.sınıf inkılap tarihi 2.hafta.docx'), 'T.C. İnkılap Tarihi');
  assert.equal(planDersi(bos, 'plan.docx'), '');
  assert.equal(planDersi({ ...bos, ciktilar: [{ kod: 'FB.6.2.3', ad: '', dersSayisi: null, aciklama: '', bilesenler: [] }] }, 'plan.docx'), 'Fen Bilimleri');
  assert.equal(sinifDuzeyi({ ...bos, ciktilar: [{ kod: 'FB.7.1.4', ad: '', dersSayisi: null, aciklama: '', bilesenler: [] }] }, 'x.docx'), 7);
  // veritabanındaki anahtarla aynı kural (sql/430 haftam_ders_anahtar)
  assert.equal(dersAnahtari('TÜRKÇE'), 'turkce');
  assert.equal(dersAnahtari('Fen Bilgisi'), 'fen bilimleri');
  assert.equal(dersAnahtari('T.C. İnkılap Tarihi'), 't c inkilap tarihi');
});

test('hafta ↔ tarih: pazartesi, numara, aralık, durum', () => {
  const yil = '2026-09-14';
  assert.equal(pazartesi('2026-10-22'), '2026-10-19');
  assert.equal(isoGun('2026-10-20'), 2);
  assert.equal(haftaNo(yil, '2026-10-20'), 6);
  assert.deepEqual(haftaAraligi(yil, [6, 7]), { bas: '2026-10-19', bit: '2026-10-30' });
  assert.equal(haftaYazi(yil, '2026-10-19', '2026-10-30'), '6.–7. hafta');
  assert.equal(tarihAraligiYazi('2026-10-19', '2026-10-30'), '19–30 Ekim');
  assert.equal(tarihAraligiYazi('2026-09-28', '2026-10-02'), '28 Eylül – 2 Ekim');
  assert.equal(planDurumu('2026-10-21', '2026-10-12', '2026-10-16'), 'bitti');
  assert.equal(planDurumu('2026-10-21', '2026-10-12', '2026-10-23'), 'bu');
  assert.equal(planDurumu('2026-10-21', '2026-10-26', '2026-10-30'), 'sirada');
});

test('okuyucu: ders, dakikalı bölüm, öğretmen adımları (sor / tahta / sayfa), öneri, kaynak; "1. Ders: Başlık" biçimi', () => {
  const plan = dersPlaniOku([
    { tur: 'tablo', satirlar: [['Ders', 'Türkçe'], ['Sınıf', '6. Sınıf'], ['Tema', 'OKUMA KÜLTÜRÜ'], ['Hafta', '7. hafta']] },
    p('1. Ders: Konuyu Bulalım'),
    p('Hedef: Öğrenci metnin konusunu söyler.'),
    p('Materyal: ders kitabı, paragraf kartları (A, B), çıkış kartı'),
    p('0–8 dk Giriş'),
    p('Öğretmen ne yapar'),
    p('Tahtaya "konu" ve "ana fikir" yazın. "Bu metin ne hakkında?" sorusunu sorun.'),
    p('Öğrenci ne yapar'),
    p('Tahminini söyler.'),
    p('8–32 dk İşleniş'),
    p('Öğretmen ne yapar'),
    p('Grupları ikişer kişiye ayırıp kitabın 52. sayfasındaki tabloyu doldurtun.'),
    p('32–40 dk Kapanış'),
    p('Öğretmen ne yapar'),
    p('Çıkış kartına "Bu metnin konusu … ." cümlesini tamamlatın.'),
    p('Öğretmene öneriler'),
    p('• Yanılgı: Konu ile başlığı karıştıranlara iki başlıklı kart verin.'),
    p('• Zaman: Okumayı 10 dakikayla sınırlayın.'),
    p('Video → https://ornek.test/video'),
  ]);
  assert.equal(planDersi(plan, 'x.docx'), 'Türkçe');
  assert.equal(sinifDuzeyi(plan, 'x.docx'), 6);
  assert.deepEqual(planHaftasi(plan, 'x.docx'), [7]);
  assert.equal(temaAdi(plan.genel.tema), 'Okuma Kültürü');
  assert.equal(plan.dersler.length, 1);
  const d = plan.dersler[0];
  assert.equal(d.ad, 'Konuyu Bulalım');
  assert.deepEqual(d.materyaller, ['ders kitabı', 'paragraf kartları (A, B)', 'çıkış kartı']);
  assert.equal(d.evreler.length, 3);
  assert.deepEqual(d.evreler.map((e) => [e.bas, e.bit]), [[0, 8], [8, 32], [32, 40]]);
  const giris = d.evreler[0].adimlar;
  assert.deepEqual(giris[0].tahta, ['konu', 'ana fikir']);
  assert.deepEqual(giris[1].sor, ['Bu metin ne hakkında?']);
  assert.ok(d.evreler[1].adimlar[0].gruplama);
  assert.deepEqual(d.evreler[1].adimlar[0].sayfa, ['52']);
  assert.deepEqual(kitapSayfalari(d), [52]);
  assert.equal(kilitSoru(d)?.kaynak, 'cikis');
  assert.deepEqual(yanilgilar(d), ['Konu ile başlığı karıştıranlara iki başlıklı kart verin.']);
  assert.equal(plan.rapor.uyarilar.length, 0);
  assert.ok(plan.kaynaklar.length + d.kaynaklar.length >= 1);
  const oz = planOzeti(plan);
  assert.equal(oz.dersSayisi, 1);
});

test('plan olmayan dosya: ders bulunamadı uyarısı', () => {
  const plan = dersPlaniOku([p('1) Aşağıdakilerden hangisi doğrudur?'), p('A) … B) … C) … D) …'), p('Doğru Cevap: B')]);
  assert.equal(plan.dersler.length, 0);
  assert.ok(plan.rapor.uyarilar.some((u) => /bulunamadı/.test(u)));
});

test('rehber yardımcıları', () => {
  assert.equal(ciktiKisaAd('Sürat ve hız kavramlarını karşılaştırabilme'), 'Sürat ve hız');
  assert.equal(ciktiKisaAd('Eşeyli ve eşeysiz üremeyi karşılaştırabilme'), 'Eşeyli ve eşeysiz üreme');
  assert.equal(sayfaYazi([63, 64, 65, 70]), '63–65, 70');
  assert.equal(adimMetni({ metin: '“Bu iki durumda ortak olan nedir?” diye sorun.', sor: ['Bu iki durumda ortak olan nedir?'] }), 'Sınıfa sorun:');
  assert.deepEqual(listeBol('a, b (c, d), e'), ['a', 'b (c, d)', 'e']);
  const a = adimlaraBol('Tahtaya “sürat” ve “hız” yazın. 66. sayfadaki tabloyu doldurtun.');
  assert.deepEqual(a[0].tahta, ['sürat', 'hız']);
  assert.deepEqual(a[1].sayfa, ['66']);
});

test('docx okuma: paragraf, tablo ve bağlantı adresi (dosya tarayıcıda okunur)', async () => {
  const zip = new JSZip();
  const w = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  zip.file(
    'word/document.xml',
    `<?xml version="1.0"?><w:document xmlns:w="w" xmlns:r="r"><w:body>${w('Ders 1 Giriş')}<w:tbl><w:tr><w:tc>${w('Ders')}</w:tc><w:tc>${w('Fen Bilimleri')}</w:tc></w:tr></w:tbl><w:p><w:hyperlink r:id="rId5"><w:r><w:t>Video</w:t></w:r></w:hyperlink></w:p><w:p/></w:body></w:document>`
  );
  zip.file('word/_rels/document.xml.rels', `<Relationships><Relationship Id="rId5" Target="https://ornek.test/v" TargetMode="External"/></Relationships>`);
  const bloklar = await docxBloklari(await zip.generateAsync({ type: 'uint8array' }));
  assert.equal(bloklar[0].tur, 'p');
  assert.equal(bloklar[1].tur, 'tablo');
  assert.ok(bloklar.some((b) => b.tur === 'p' && b.metin.includes('https://ornek.test/v')));
});
