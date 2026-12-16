import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { docxBloklari } from '../src/lib/dersPlani/docx';
import { adimlaraBol, dersPlaniOku, listeBol, type Blok } from '../src/lib/dersPlani/okuyucu';
import { odevHazirla, odevHazirOku, odevHazirTemizle, oyunAraAl, oyunAraHazirla } from '../src/lib/haftamGecis';
import { devamEt, duraklat, gecenMs, saatDakika, sureBaslangic } from '../src/lib/dersPlani/dersDurumu';
import { plansizDers } from '../src/lib/dersPlani/plansiz';
import { gruplaBol, kisaAd, rastgeleSec, yuzdeler } from '../src/lib/dersPlani/sinifAraclari';
import { adimMetni, ciktiKisaAd, kilitSoru, ogrenciOzeti, kitapSayfalari, sayfaYazi, tahtaPuntosu, yanilgilar } from '../src/lib/dersPlani/rehber';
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

// Aşama 432: konuyla ilgili deneme başarısı (karnelerle aynı doğru/yanlış ve seviye kuralı)
test('deneme: konu / bağlı kazanım seçimi ve şube özeti', async () => {
  const { ilgiliBasari, soruSecici } = await import('../src/lib/dersPlani/denemeIlgi');
  const s = soruSecici(['FB.6.2.3', 'FB.6.3.1']);
  assert.ok(s.konu('F.6.2.3.1'));
  assert.ok(s.konu('6.2.3'));
  assert.ok(!s.konu('F.6.2.4.1'));
  assert.ok(s.bagli('F.6.2.1.2'));
  assert.ok(!s.bagli('F.6.2.3.1'));
  assert.ok(!s.bagli('F.6.1.4.1'));
  const q = (no: number, answer: string, kazanimCode: string) => ({ no, answer, kazanimCode }) as any;
  const sinav = { id: 'e1', name: 'D1', examDate: '2026-10-10', subjects: [{ key: 'fen' }], questions: { fen: [q(1, 'A', 'F.6.2.1.1'), q(2, 'B', 'F.6.2.2.1'), q(3, 'C', 'F.6.1.1.1'), q(4, 'D', 'F.6.2.1.2')] } };
  const c = (id: string, cls: string, ans: string) => ({ examId: 'e1', studentId: id, studentName: id, classId: cls, answers: { fen: ans } });
  const r = ilgiliBasari([sinav], [c('a', '6a', 'ABXD'), c('b', '6a', 'AXXX'), c('k', '6b', 'XXXX'), c('yok', '6b', '    ')], 'fen', ['FB.6.2.3']);
  assert.equal(r.kapsam, 'bagli'); // konu henüz denemede yok → aynı ünitenin önceki kazanımları (6.2.1, 6.2.2)
  const a = r.ogrenciler.find((x) => x.id === 'a')!;
  assert.deepEqual([a.d, a.total, a.rate, a.seviye], [3, 3, 100, 'iyi']); // 3. soru (6.1.1) sayılmaz
  const b = r.ogrenciler.find((x) => x.id === 'b')!;
  assert.deepEqual([b.d, b.total, b.rate, b.seviye], [1, 3, 33, 'etut']);
  assert.equal(r.ogrenciler.some((x) => x.id === 'yok'), false); // oturuma girmeyen hesaba girmez
  assert.equal(r.subeler['6a'].ort, 67);
  assert.deepEqual(r.subeler['6b'].dagilim, { iyi: 0, tekrar: 0, etut: 0, kritik: 1 });
  const r2 = ilgiliBasari([sinav], [c('a', '6a', 'ABCD')], 'fen', ['FB.7.1.1']);
  assert.equal(r2.kapsam, 'ders');
  assert.equal(r2.ogrenciler[0].total, 4);
  assert.equal(ilgiliBasari([sinav], [], 'mat', ['FB.6.2.3']).kapsam, 'yok');
});

test('tahta puntosu: uzun metinde bir/iki kademe küçülür, 0\'ın altına inmez', () => {
  assert.equal(tahtaPuntosu(40, 1), 1);
  assert.equal(tahtaPuntosu(150, 1), 0);
  assert.equal(tahtaPuntosu(150, 2), 1);
  assert.equal(tahtaPuntosu(300, 2), 0);
  assert.equal(tahtaPuntosu(300, 0), 0);
  assert.equal(tahtaPuntosu(10, 9), 2);
});

test('ders süresi: ders saatinden sayılır, duraklatılır, devam eder', () => {
  assert.equal(saatDakika('08:30'), 510);
  assert.equal(saatDakika('8.30'), 510);
  assert.equal(saatDakika('x'), null);
  assert.equal(saatDakika(null), null);
  const t = (s: number, d: number) => new Date(2026, 9, 20, s, d, 0);
  // ders 08:30'da, şimdi 08:37 → 7 dk geçmiş
  assert.equal(gecenMs(sureBaslangic(t(8, 37), '08:30', 40, true), t(8, 37).getTime()), 7 * 60000);
  // ders saati dışında / saatinden değil → şimdiden (0)
  assert.equal(gecenMs(sureBaslangic(t(10, 0), '08:30', 40, true), t(10, 0).getTime()), 0);
  assert.equal(gecenMs(sureBaslangic(t(8, 37), '08:30', 40, false), t(8, 37).getTime()), 0);
  // duraklat: süre durur; devam: kaldığı yerden
  const s0 = { toplam: 0, devam: 1000 };
  const dur = duraklat(s0, 61000);
  assert.equal(gecenMs(dur, 500000), 60000);
  assert.equal(gecenMs(devamEt(dur, 500000), 530000), 90000);
});

test('sınıf araçları: kısa ad, rastgele (tekrarsız), gruplar, yüzde', () => {
  assert.equal(kisaAd('Ayşe Nur Demir'), 'Ayşe D.');
  assert.equal(kisaAd('Can'), 'Can');
  const yarim = () => 0.5;
  const r = rastgeleSec(['a', 'b', 'c', 'd'], yarim);
  assert.equal(r.secilen, 'c');
  assert.equal(r.kalan.length, 3);
  assert.equal(rastgeleSec([], yarim).secilen, null);
  const hepsi = new Set<number>();
  let havuz = [1, 2, 3, 4, 5];
  while (havuz.length) {
    const x = rastgeleSec(havuz);
    hepsi.add(x.secilen as number);
    havuz = x.kalan;
  }
  assert.equal(hepsi.size, 5);
  const g = gruplaBol([1, 2, 3, 4, 5, 6, 7], 3);
  assert.equal(g.length, 3);
  assert.ok(g.every((x) => x.length >= 2 && x.length <= 3));
  assert.equal(g.flat().length, 7);
  assert.deepEqual(gruplaBol([], 3), []);
  assert.deepEqual(yuzdeler([1, 1, 2, 0]), [25, 25, 50, 0]);
  assert.deepEqual(yuzdeler([0, 0]), [0, 0]);
});

test('adım: "Beklenen cevap" cümlesi önceki sorunun cevabı olur, kendi adımı olmaz (482)', () => {
  const a = adimlaraBol('Sınıfa “Bitkiler neden ışığa ihtiyaç duyar?” diye sorun. Beklenen cevap: Besin üretmek için. Sonra tahtaya “fotosentez” yazın.');
  assert.equal(a.length, 2);
  assert.equal(a[0].cevap, 'Besin üretmek için.');
  assert.deepEqual(a[0].sor, ['Bitkiler neden ışığa ihtiyaç duyar?']);
  assert.equal(a[1].cevap, undefined);
  const b = adimlaraBol('“Madde hangi hâllerde bulunur?” sorusunu sorun (Beklenen cevap: katı, sıvı, gaz).');
  assert.equal(b.length, 1);
  assert.equal(b[0].cevap, 'katı, sıvı, gaz');
  assert.ok(!/Beklenen/.test(b[0].metin));
  assert.equal(adimlaraBol('Konuyu özetleyin.')[0].cevap, undefined);
});

test('Haftam → Ödev / Oyunlar köprüsü: bir kez okunur, süresi dolunca yok sayılır (483)', () => {
  assert.equal(odevHazirOku(), null);
  odevHazirla({ classId: 'c1', subject: 'Fen Bilimleri', title: 'Konu · pekiştirme', outcomes: ['FB.7.1.5 Hücre'] });
  assert.equal(odevHazirOku()?.classId, 'c1');
  assert.equal(odevHazirOku()?.outcomes[0], 'FB.7.1.5 Hücre'); // okumak silmez (form iki kez çizilebilir)
  odevHazirTemizle();
  assert.equal(odevHazirOku(), null);
  oyunAraHazirla('FB.7.1.5');
  assert.equal(oyunAraAl(), 'FB.7.1.5');
  assert.equal(oyunAraAl(), null); // ikinci okuma boş
  const gercek = Date.now;
  try {
    oyunAraHazirla('x');
    Date.now = () => gercek() + 30000;
    assert.equal(oyunAraAl(), null);
    odevHazirla({ classId: 'c', subject: 's', title: 't', outcomes: [] });
    // Aşama 718 (B17-04): ödev köprüsü 2 dakika
    Date.now = () => gercek() + 60000;
    assert.notEqual(odevHazirOku(), null);
    Date.now = () => gercek() + 160000;
    assert.equal(odevHazirOku(), null);
  } finally {
    Date.now = gercek;
  }
});

test('Aşama 484: öğrenci özeti yalnız izinli alanları taşır (öğretmen notu, öneri, beklenen cevap sızmaz)', () => {
  const plan = dersPlaniOku([
    p('Fen Bilimleri 6. Sınıf 3. Hafta'),
    p('Ders 1: Hücre'),
    p('Hedef: Hücrenin bölümlerini söyler.'),
    p('Ders öncesi (öğretmen): GİZLİ-OGRETMEN-HAZIRLIGI'),
    p('Ders öncesi (öğrenci): Defterini getir.'),
  ]);
  const o = ogrenciOzeti(plan);
  const json = JSON.stringify(o);
  assert.ok(!json.includes('GİZLİ-OGRETMEN-HAZIRLIGI'));
  for (const d of o.dersler) assert.deepEqual(Object.keys(d).sort(), ['ad', 'hazirlik', 'hedef', 'kilit', 'kitap', 'no']);
  assert.ok(o.dersler.length <= 40);
});

test('Aşama 495: plansız ders — 3 soru giriş/işleniş/kapanışa dağılır, soru yoksa kapanış kendi cümlesiyle anlatma olur', () => {
  const k = { code: 'F.6.1.1', text: 'Hücrenin bölümlerini açıklar.', konu: 'Hücre' };
  const d = plansizDers(k, [{ metin: 'S1?', cevap: 'a' }, { metin: 'S2?', cevap: 'b' }, { metin: 'S3?', cevap: 'c' }]);
  assert.equal(d.evreler.length, 3);
  assert.equal(kilitSoru(d)?.metin, 'S3?');
  assert.equal(kilitSoru(d)?.cevap, 'c');
  assert.equal(d.hedef, k.text);
  const bos = plansizDers(k, []);
  assert.match(kilitSoru(bos)?.metin || '', /Kendi cümlenizle/);
  assert.equal(plansizDers(k, [{ metin: 'S1?', cevap: 'a' }]).evreler[2].adimlar[0].sor[0].includes('Kendi cümlenizle'), true);
});
