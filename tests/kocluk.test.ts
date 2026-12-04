// Aşama 490: koçluk grupları yardımcıları
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aciklar, arsivler, bas, duzeyAd, duzeylerYazisi, farkYaz, farkYonu, filtreleGruplar, kisaAd, netYaz, norm, uyariYazisi, type KoclukGrup } from '../src/lib/kocluk';

const g = (ad: string, koc: string | null, arsiv: string | null = null): KoclukGrup => ({ id: ad, ad, koc_id: null, koc_ad: koc, benim: false, arsiv_at: arsiv, created_at: '2026-12-01', uye_sayisi: 0, duzeyler: [], uyari_sayisi: 0 });

test('netYaz: bir ondalık, Türkçe virgül, boşta çizgi', () => {
  assert.equal(netYaz(7.84), '7,8');
  assert.equal(netYaz(0), '0,0');
  assert.equal(netYaz(null), '–');
  assert.equal(netYaz(Number.NaN), '–');
});

test('farkYaz ve farkYonu: işaret ve yön', () => {
  assert.equal(farkYaz(1.24), '+1,2');
  assert.equal(farkYaz(-0.44), '−0,4');
  assert.equal(farkYaz(0.01), '0,0');
  assert.equal(farkYaz(null), '–');
  assert.equal(farkYonu(1), 'yukari');
  assert.equal(farkYonu(-1), 'asagi');
  assert.equal(farkYonu(0.04), 'sabit');
  assert.equal(farkYonu(undefined), 'yok');
});

test('duzeylerYazisi: tek, iki, üç düzey', () => {
  assert.equal(duzeylerYazisi([8]), '8. sınıf');
  assert.equal(duzeylerYazisi([8, 7]), '7. ve 8. sınıf');
  assert.equal(duzeylerYazisi([8, 5, 7, 7]), '5., 7. ve 8. sınıf');
  assert.equal(duzeylerYazisi([null, undefined]), '');
  assert.equal(duzeyAd(null), 'Düzey yok');
  assert.equal(duzeyAd(8), '8. sınıf');
});

test('kisaAd ve bas', () => {
  assert.equal(kisaAd('Ayşe Kaya'), 'Ayşe K.');
  assert.equal(kisaAd('Ayşe Nur İlhan'), 'Ayşe Nur İ.');
  assert.equal(kisaAd('Ali'), 'Ali');
  assert.equal(kisaAd(''), '');
  assert.equal(bas('ışıl öz'), 'IÖ');
  assert.equal(bas(''), '?');
});

test('norm ve filtreleGruplar: Türkçe harf farkı gözetilmez', () => {
  assert.equal(norm('IŞIK Çağrı'), 'isik cagri');
  const l = [g('8. sınıf LGS', 'Ayşe Öztürk'), g('7. sınıf', 'Mehmet Yılmaz')];
  assert.equal(filtreleGruplar(l, 'lgs').length, 1);
  assert.equal(filtreleGruplar(l, 'OZTURK').length, 1);
  assert.equal(filtreleGruplar(l, '').length, 2);
  assert.equal(filtreleGruplar(l, 'yok').length, 0);
});

test('açık ve arşiv ayrımı, uyarı yazısı', () => {
  const l = [g('a', null), g('b', null, '2026-12-02')];
  assert.equal(aciklar(l).length, 1);
  assert.equal(arsivler(l)[0].ad, 'b');
  assert.equal(uyariYazisi('dusus'), 'Son denemelerde art arda düşüş');
  assert.equal(uyariYazisi('bilinmeyen'), 'bilinmeyen');
});

// ---------------------------------------------------------------------------- Aşama 491
import { dikkatSirasi, duzeyinZayiflari, egriNoktalari, grupOrtalamasi, hedefOrani, hedefeKalan, hedefteMi, kisaTarih, netDegisimi, ozetSayilari, puanYaz, rozetSeviyesi, sonNet, sparkCiz, tabloSirasi, uyariAciklamasi, zayifOran, type KoclukOgrenci, type KoclukOzet } from '../src/lib/kocluk';

const o = (id: string, ad: string, sinif: string, net: Array<number | null>, ek: Partial<KoclukOgrenci> = {}): KoclukOgrenci => ({ id, ad, sinif, duzey: 8, net, puan: null, hedef: null, soru: 0, uyarilar: [], ...ek });

test('sonNet ve netDegisimi: girmediği denemeler atlanır', () => {
  assert.equal(sonNet([50, null, 55, null]), 55);
  assert.equal(sonNet([null, null]), null);
  assert.equal(netDegisimi([50, null, 55.5, null]), 5.5);
  assert.equal(netDegisimi([50, null]), null);
  assert.equal(netDegisimi([60, 52]), -8);
});

test('hedef: puan olarak, kalan ve oran', () => {
  assert.equal(hedefeKalan({ puan: 420, hedef: 470 }), 50);
  assert.equal(hedefeKalan({ puan: 480, hedef: 470 }), -10);
  assert.equal(hedefeKalan({ puan: null, hedef: 470 }), null);
  assert.equal(hedefteMi({ puan: 470, hedef: 470 }), true);
  assert.equal(hedefteMi({ puan: 400, hedef: 470 }), false);
  assert.equal(hedefteMi({ puan: 400, hedef: null }), false);
  assert.equal(hedefOrani({ puan: 235, hedef: 470 }), 0.5);
  assert.equal(hedefOrani({ puan: 600, hedef: 470 }), 1);
  assert.equal(puanYaz(420), '420');
  assert.equal(puanYaz(420.55), '420,6');
  assert.equal(puanYaz(null), '–');
  assert.equal(kisaTarih('2026-10-05'), '5 Eki');
  assert.equal(kisaTarih(null), '');
});

test('grupOrtalamasi: son iki denemeden fark', () => {
  const d = { duzey: 8, n: 3, sinavlar: [{ id: 'a', ad: 'A', tarih: null, katilan: 3, ort: 50 }, { id: 'b', ad: 'B', tarih: null, katilan: 3, ort: 53.2 }, { id: 'c', ad: 'C', tarih: null, katilan: 0, ort: null }] };
  const g = grupOrtalamasi(d);
  assert.equal(g.son, 53.2);
  assert.equal(g.onceki, 50);
  assert.equal(g.fark, 3.2);
  assert.equal(g.sinav?.id, 'b');
  assert.deepEqual(grupOrtalamasi(undefined), { son: null, onceki: null, fark: null, sinav: null });
  assert.equal(grupOrtalamasi({ duzey: 8, n: 1, sinavlar: [d.sinavlar[0]] }).fark, null);
});

test('ozetSayilari: hedefe ulaşan, soru çözen, dikkat', () => {
  const l = [
    o('1', 'Ali', '8/A', [50], { puan: 480, hedef: 470, soru: 12 }),
    o('2', 'Veli', '8/A', [50], { puan: 400, hedef: 470, soru: 0, uyarilar: [{ kod: 'hedef', fark: 70 }] }),
    o('3', 'Can', '8/B', [50], { soru: null, uyarilar: [{ kod: 'dusus' }, { kod: 'soru' }] }),
  ];
  assert.deepEqual(ozetSayilari(l), { n: 3, hedefli: 2, hedefte: 1, soruCozen: 1, dikkat: 2, ikiVeUstu: 1 });
});

test('dikkatSirasi ve tabloSirasi', () => {
  const l = [
    o('1', 'Zeynep Aksu', '8/B', [], { uyarilar: [{ kod: 'soru' }] }),
    o('2', 'Ali Can', '8/A', [], { uyarilar: [{ kod: 'soru' }, { kod: 'dusus' }] }),
    o('3', 'Çağla Er', '8/A', []),
    o('4', 'Ahmet Bal', '8/B', [], { uyarilar: [{ kod: 'soru' }] }),
  ];
  assert.deepEqual(dikkatSirasi(l).map((x) => x.id), ['2', '4', '1']);
  assert.deepEqual(tabloSirasi(l).map((x) => x.id), ['2', '3', '4', '1']);
  assert.equal(rozetSeviyesi(0), 0);
  assert.equal(rozetSeviyesi(1), 1);
  assert.equal(rozetSeviyesi(3), 2);
});

test('uyariAciklamasi: sayısal ayrıntı', () => {
  assert.equal(uyariAciklamasi({ kod: 'hedef', fark: 50 }), 'Hedef puanın 50 puan altında');
  assert.equal(uyariAciklamasi({ kod: 'katilim', adet: 2 }), 'Son 3 denemeden 2 tanesine girmedi');
  assert.equal(uyariAciklamasi({ kod: 'dusus' }), 'Son denemelerde art arda düşüş');
  assert.equal(uyariAciklamasi({ kod: 'soru' }), '14 gündür soru girişi yok');
});

test('sparkCiz: boşlukta kopar, tek noktada yalnız nokta, yön', () => {
  assert.equal(sparkCiz([]).d, '');
  assert.equal(sparkCiz([null, null]).yon, 'yok');
  const t = sparkCiz([50]);
  assert.ok(t.son && t.d.startsWith('M'));
  const k = sparkCiz([50, null, 55]);
  assert.equal((k.d.match(/M/g) || []).length, 2); // iki parça
  assert.equal(k.yon, 'yukari');
  assert.equal(sparkCiz([60, 52]).yon, 'asagi');
  assert.equal(sparkCiz([50, 50]).yon, 'sabit');
});

test('zayifOran ve düzey süzgeci', () => {
  assert.equal(zayifOran({ dogru: 13, yanlis: 0, bos: 3 }), 81);
  assert.equal(zayifOran({ dogru: 0, yanlis: 0, bos: 0 }), 0);
  const ozet = { deneme_acik: true, soru_acik: true, duzeyler: [], ogrenciler: [], zayif: [{ duzey: 8, ders: 'Matematik', kod: 'M.2', ad: 'Kareköklü', dogru: 0, yanlis: 16, bos: 0, ogrenci: 6 }, { duzey: 7, ders: 'Fen', kod: 'F.1', ad: 'Basınç', dogru: 5, yanlis: 5, bos: 0, ogrenci: 5 }] } as KoclukOzet;
  assert.equal(duzeyinZayiflari(ozet, 8).length, 1);
  assert.equal(duzeyinZayiflari(null, 8).length, 0);
});

test('egriNoktalari: en düşük / en yüksek öğrenci dizisinden', () => {
  const d = { duzey: 8, n: 2, sinavlar: [{ id: 'a', ad: 'A', tarih: null, katilan: 2, ort: 55 }, { id: 'b', ad: 'B', tarih: null, katilan: 1, ort: 60 }] };
  const p = egriNoktalari(d, [o('1', 'a', 'x', [50, 60]), o('2', 'b', 'x', [60, null])]);
  assert.equal(p[0].en, 50);
  assert.equal(p[0].cok, 60);
  assert.equal(p[1].en, 60);
  assert.equal(p[1].cok, 60);
  assert.deepEqual(egriNoktalari(undefined, []), []);
});

// ---------------------------------------------------------------------------- Aşama 492
import { raporDosyaKoku, raporTablolari } from '../src/lib/koclukRapor';

test('rapor: düzey başına bölüm, iletişim yok, bölüm kapalıysa sütun yok', () => {
  const ozet: KoclukOzet = {
    deneme_acik: true,
    soru_acik: true,
    duzeyler: [
      { duzey: 8, n: 2, sinavlar: [{ id: 'a', ad: 'D1', tarih: '2026-10-05', katilan: 2, ort: 50 }, { id: 'b', ad: 'D2', tarih: '2026-10-19', katilan: 1, ort: 55 }] },
      { duzey: 7, n: 1, sinavlar: [] },
    ],
    ogrenciler: [
      o('1', 'Zeki Ak', '8/B', [48, null], { puan: 400, hedef: 470, soru: 12, uyarilar: [{ kod: 'hedef', fark: 70 }] }),
      o('2', 'Ali Can', '8/A', [52, 55], { puan: 420, hedef: 410, soru: 0 }),
      { ...o('3', 'Ece Su', '7/A', []), duzey: 7 },
    ],
    zayif: [{ duzey: 8, ders: 'Matematik', kod: 'M.2', ad: 'Kareköklü', dogru: 1, yanlis: 3, bos: 0, ogrenci: 2 }],
  };
  const r = raporTablolari({ ad: 'LGS Koçluğu', koc_ad: 'Ayşe Koç' }, ozet, '2026-12-03');
  assert.equal(r.bolumler.length, 2);
  assert.equal(r.bolumler[0].baslik, '7. sınıf');
  const b8 = r.bolumler[1];
  assert.deepEqual(b8.ogrBaslik, ['Öğrenci', 'Sınıf', '5 Eki', '19 Eki', 'Değişim', 'Son puan', 'Hedef', 'Soru (14 gün)', 'Uyarılar']);
  assert.equal(b8.ogrSatir[0][0], 'Ali Can'); // sınıf sırası, sıralama listesi değil
  assert.equal(b8.ogrSatir[0][6], '410 (hedefte)');
  assert.equal(b8.ogrSatir[1][3], '–'); // girmediği deneme
  assert.equal(b8.ogrSatir[1][6], '470 (70 kaldı)');
  assert.equal(b8.ogrSatir[1][8], 'Hedef puanın 70 puan altında');
  assert.equal(b8.sinavSatir[0][0], 'D2'); // yeniden eskiye
  assert.equal(b8.zayifSatir[0][2], '%25');
  assert.ok(!JSON.stringify(r).match(/telefon|e-posta|veli/i));
  const kapali = raporTablolari({ ad: 'X', koc_ad: null }, { ...ozet, deneme_acik: false, soru_acik: false }, '2026-12-03');
  assert.deepEqual(kapali.bolumler[1].ogrBaslik, ['Öğrenci', 'Sınıf', 'Uyarılar']);
  assert.equal(kapali.bolumler[1].zayifSatir.length, 0);
  assert.equal(raporDosyaKoku('LGS Koçluğu / 8. Şube', '2026-12-03'), 'kocluk-lgs-koclugu-8-sube-2026-12-03');
});

// ---------------------------------------------------------------------------- Aşama 499
import { haftaAraligi, kayitAraligi, kocHedefleri, uyeOgrencisi, uyeSiniflari } from '../src/lib/kocluk';

test('koç: üye öğrenci ve sınıf biçimine çevrilir (iletişim yok)', () => {
  const u = [
    { id: 's1', ad: 'Ali', no: '12', sinif: '8/B', duzey: 8, giris_at: '2026-11-01', sinif_id: 'c8b', kurum_id: 'k1' },
    { id: 's2', ad: 'Can', no: null, sinif: '8/A', duzey: 8, giris_at: '2026-11-01', sinif_id: 'c8a', kurum_id: 'k1' },
    { id: 's3', ad: 'Ece', no: null, sinif: '8/B', duzey: 8, giris_at: '2026-11-01', sinif_id: 'c8b', kurum_id: 'k1' },
  ];
  const o = uyeOgrencisi(u[0]);
  assert.equal(o.classId, 'c8b');
  assert.equal(o.className, '8/B');
  assert.equal(o.email, undefined);
  assert.equal(o.phone, undefined);
  assert.deepEqual(uyeSiniflari(u).map((c) => [c.id, c.name, c.kurumId]), [['c8a', '8/A', 'k1'], ['c8b', '8/B', 'k1']]);
});

test('koç: yalnız kendi gerçek hedefleri, güncel olanlar, yeniden eskiye', () => {
  const t = (id: string, bas: string, ek: Record<string, unknown> = {}) => ({ id, targetType: 'student' as const, studentId: 's1', weekStartDate: bas, targetDays: 7, targetQuestions: 100, assignedByTeacherId: 'ben', ...ek });
  const hepsi = [
    t('a', '2026-11-30'),
    t('b', '2026-12-07'),
    t('eski', '2026-10-01'),
    t('baskasi', '2026-11-30', { assignedByTeacherId: 'o' }),
    t('konu', '2026-11-30', { fromPlan: true, targetQuestions: 0 }),
    t('diger', '2026-11-30', { studentId: 's2' }),
    { ...t('sinif', '2026-11-30'), targetType: 'class' as const },
  ];
  const l = kocHedefleri(hepsi, 's1', (x) => x.assignedByTeacherId === 'ben', '2026-12-03');
  assert.deepEqual(l.map((x) => x.id), ['b', 'a']);
  assert.deepEqual(kayitAraligi(l, '2026-12-03'), { bas: '2026-11-30', bit: '2026-12-03' });
  assert.equal(kayitAraligi([], '2026-12-03'), null);
  assert.deepEqual(kayitAraligi([t('x', '2024-01-01', { targetDays: 732 })], '2026-12-03'), { bas: '2024-11-27', bit: '2026-01-01' }); // 400 gün sınırı
});

test('koç: haftanın aralığı başlangıç gününe göre', () => {
  assert.deepEqual(haftaAraligi('2026-12-03'), { bas: '2026-11-30', bit: '2026-12-06' }); // Perşembe → Pazartesi
  assert.deepEqual(haftaAraligi('2026-11-30'), { bas: '2026-11-30', bit: '2026-12-06' });
  assert.deepEqual(haftaAraligi('2026-12-03', 0), { bas: '2026-11-29', bit: '2026-12-05' });
});

// Aşama 504: görüş, öz değerlendirme, plan uyumu yardımcıları
import { gorusIstenebilir, gunYazisi, haftaYazisi, planOzeti, puanAdi, puanTonu, uyumTonu, uyumYuzde, yanitTonu } from '../src/lib/kocluk';

test('504: plan uyumu yüzdesi ve tonu', () => {
  assert.equal(uyumYuzde(3, 4), 75);
  assert.equal(uyumYuzde(0, 0), null);
  assert.equal(uyumTonu(75), 'success');
  assert.equal(uyumTonu(50), 'warning');
  assert.equal(uyumTonu(49), 'danger');
  assert.equal(uyumTonu(null), 'neutral');
});

test('504: plan özeti önce bu hafta, görev yoksa geçen hafta', () => {
  assert.equal(planOzeti({ bu_y: 1, bu_t: 2, gecen_y: 4, gecen_t: 4 }).etiket, '%50');
  assert.equal(planOzeti({ bu_y: 0, bu_t: 0, gecen_y: 3, gecen_t: 4 }).etiket, '%75');
  assert.equal(planOzeti({ bu_y: 0, bu_t: 0, gecen_y: 0, gecen_t: 0 }).yuzde, null);
  assert.equal(planOzeti(null).etiket, '–');
});

test('504: puan adı ve tonu', () => {
  assert.equal(puanAdi(1), 'Çok zor');
  assert.equal(puanAdi(5), 'Çok iyi');
  assert.equal(puanAdi(null), '–');
  assert.equal(puanTonu(2), 'danger');
  assert.equal(puanTonu(3), 'warning');
  assert.equal(puanTonu(4), 'success');
  assert.equal(yanitTonu('kotu'), 'danger');
  assert.equal(yanitTonu(null), 'neutral');
});

test('504: görüş 7 günde bir istenir', () => {
  const simdi = Date.parse('2026-12-10T10:00:00Z');
  assert.equal(gorusIstenebilir(null, simdi), true);
  assert.equal(gorusIstenebilir('2026-12-05T10:00:00Z', simdi), false);
  assert.equal(gorusIstenebilir('2026-12-03T10:00:00Z', simdi), true);
});

test('504: gün ve hafta yazısı', () => {
  const simdi = new Date(2026, 11, 10, 12);
  assert.equal(gunYazisi(new Date(2026, 11, 10, 8).toISOString(), simdi), 'bugün');
  assert.equal(gunYazisi(new Date(2026, 11, 9, 8).toISOString(), simdi), 'dün');
  assert.equal(gunYazisi(null, simdi), '');
  assert.match(haftaYazisi('2026-11-30'), /haftası$/);
  assert.equal(haftaYazisi(null), '');
});

// Aşama 505: görüşme formu denetimi, uyarı kapatma, görüşme uyarısı yazısı
import { bugunYmd, gorusmeHatasi, uyariAciklamasi as uyariAciklamasi505, uyariKapatilir } from '../src/lib/kocluk';

test('505: görüşme formu kuralları (veritabanıyla aynı)', () => {
  const b = '2026-12-04';
  const g = { tarih: b, tur: 'yuz' as const, not: 'konuştuk', karar: '', sonraki: '' };
  assert.equal(gorusmeHatasi(g, b), null);
  assert.match(gorusmeHatasi({ ...g, tarih: '2026-12-05' }, b) || '', /ileri/);
  assert.match(gorusmeHatasi({ ...g, tarih: '2025-12-01' }, b) || '', /bir yıl/);
  assert.match(gorusmeHatasi({ ...g, not: '  ', karar: '' }, b) || '', /karar/);
  assert.equal(gorusmeHatasi({ ...g, not: '', karar: 'Günde 40 soru' }, b), null);
  assert.match(gorusmeHatasi({ ...g, sonraki: b }, b) || '', /sonra/);
  assert.equal(gorusmeHatasi({ ...g, sonraki: '2026-12-11' }, b), null);
  assert.match(gorusmeHatasi({ ...g, sonraki: '2027-07-01' }, b) || '', /6 ay/);
  assert.match(gorusmeHatasi({ ...g, not: 'x'.repeat(1001) }, b) || '', /1000/);
});

test('505: uyarı kapatma imza ister; görüşme uyarısı yazısı', () => {
  assert.equal(uyariKapatilir({ kod: 'dusus' }), false);
  assert.equal(uyariKapatilir({ kod: 'dusus', imza: 'e1' }), true);
  assert.equal(uyariAciklamasi505({ kod: 'gorusme', gun: 40 }), 'Son görüşme 40 gün önce');
  assert.equal(uyariAciklamasi505({ kod: 'gorusme', gun: null }), 'Hiç görüşme yapılmadı');
  assert.match(bugunYmd(new Date('2026-12-04T22:30:00Z')), /^2026-12-05$/); // İstanbul UTC+3
});

// Aşama 506: koç notu formu ve öğrencinin "sonraki görüşme" yazısı
import { notHatasi, sonrakiGorusmeYazisi, NOT_SABLONLARI } from '../src/lib/kocluk';

test('506: koç notu denetimi (veritabanıyla aynı sınırlar)', () => {
  assert.equal(notHatasi('Görüşme', 'Yanıma gel', 1), null);
  assert.match(notHatasi('  ', 'x', 1) || '', /Başlık/);
  assert.match(notHatasi('x'.repeat(81), 'x', 1) || '', /80/);
  assert.match(notHatasi('a', ' ', 1) || '', /Mesaj/);
  assert.match(notHatasi('a', 'x'.repeat(1501), 1) || '', /1500/);
  assert.match(notHatasi('a', 'b', 0) || '', /öğrenci/);
  assert.match(notHatasi('a', 'b', 151) || '', /150/);
  for (const s of NOT_SABLONLARI) assert.equal(notHatasi(s.baslik, s.metin, 1), null, s.ad);
});

test('506: sonraki görüşme yalnız bugün ve sonrası için yazılır', () => {
  const b = '2026-12-04';
  assert.equal(sonrakiGorusmeYazisi(null, b), null);
  assert.equal(sonrakiGorusmeYazisi('2026-12-03', b), null);
  assert.equal(sonrakiGorusmeYazisi(b, b), 'bugün');
  assert.equal(sonrakiGorusmeYazisi('2026-12-05', b), 'yarın');
  assert.ok(sonrakiGorusmeYazisi('2026-12-11', b));
  assert.equal(sonrakiGorusmeYazisi('11.12.2026', b), null);
});

// Aşama 507: hedef puanı kim yazdı / başkasının hedefi için onay
import { hedefKimYazisi, hedefOnayGerekir } from '../src/lib/kocluk';

test('507: hedef yazanı ve onay kuralı', () => {
  const simdi = new Date('2026-12-04T10:00:00+03:00');
  assert.equal(hedefKimYazisi(null), '');
  assert.equal(hedefKimYazisi({ kim: 'Koc Kemal', at: '2026-12-04T08:00:00+03:00', benim: true }, simdi), 'Hedefi siz yazdınız · bugün');
  assert.equal(hedefKimYazisi({ kim: 'Rana Rehber', at: '2026-12-03T08:00:00+03:00', benim: false }, simdi), 'Hedefi Rana R. yazdı · dün');
  assert.equal(hedefKimYazisi({ kim: 'Öğrenci', at: null, benim: false }, simdi), 'Hedefi öğrenci yazdı');
  assert.equal(hedefKimYazisi({ kim: null, at: null, benim: false }, simdi), 'Hedef başka bir ekrandan yazıldı');
  const b = { kim: 'Rana Rehber', at: null, benim: false };
  assert.equal(hedefOnayGerekir(b, 450, 470), true);
  assert.equal(hedefOnayGerekir(b, 450, null), true);
  assert.equal(hedefOnayGerekir(b, 450, 450), false);
  assert.equal(hedefOnayGerekir({ ...b, benim: true }, 450, 470), false);
  assert.equal(hedefOnayGerekir(null, null, 470), false);
});

// Aşama 509: yazışma akışı (koçun notları + öğrencinin yazdıkları)
import { yazismaAkisi } from '../src/lib/kocluk';

test('509: yazışma akışı yeniden eskiye, yön işaretli', () => {
  const a = yazismaAkisi(
    [{ id: '1', baslik: 'Görüşme', metin: 'gel', at: '2026-12-02T10:00:00Z' }],
    [
      { id: 'a', metin: 'tamam', at: '2026-12-03T10:00:00Z', okundu: true },
      { id: 'b', metin: 'ilk', at: '2026-12-01T10:00:00Z', okundu: false },
    ]
  );
  assert.deepEqual(a.map((x) => x.id), ['m-a', 'n-1', 'm-b']);
  assert.deepEqual(a.map((x) => x.yon), ['ogrenci', 'koc', 'ogrenci']);
  assert.equal(a[1].baslik, 'Görüşme');
  assert.equal(yazismaAkisi([], []).length, 0);
});

// Aşama 512: deneme sonrası öneri ve haftalık özet
import { adlarYazisi, denemeSonrasi, denemeSonrasiSablonu, haftalikHucreler, NOT_BASLIK_EN_COK, NOT_METIN_EN_COK } from '../src/lib/kocluk';

const o512 = (id: string, ad: string, net: Array<number | null>): KoclukOgrenci => ({ id, ad, sinif: '8/A', duzey: 8, net, puan: null, hedef: null, soru: null, uyarilar: [] });
const d512 = (tarih: string | null) => ({
  duzey: 8,
  n: 4,
  sinavlar: [
    { id: 'e1', ad: 'D1', tarih: '2026-11-01', katilan: 4, ort: 50 },
    { id: 'e2', ad: 'D2', tarih: '2026-11-15', katilan: 3, ort: 50 },
    { id: 'e3', ad: 'LGS 3', tarih, katilan: 3, ort: 50 },
  ],
});

test('512: deneme sonrası düşen / girmeyen / yükselen', () => {
  const ogr = [
    o512('a', 'Ali Kaya', [50, 52, 47]), // −5 düştü
    o512('b', 'Banu Er', [40, null, 46]), // girmediği atlanır: 40 → 46 = +6
    o512('c', 'Can Ak', [60, 61, null]), // girmedi
    o512('d', 'Deniz Su', [55, 56, 57]), // +1: değişim yok
    o512('e', 'Ece Yıl', [null, null, 30]), // önceki yok: sayılmaz
  ];
  const r = denemeSonrasi(d512('2026-11-29'), ogr, '2026-12-04');
  assert.ok(r);
  assert.equal(r!.sinav.id, 'e3');
  assert.deepEqual(r!.dusen.map((o) => o.id), ['a']);
  assert.deepEqual(r!.yukselen.map((o) => o.id), ['b']);
  assert.deepEqual(r!.girmeyen.map((o) => o.id), ['c']);
  // eski deneme, gelecek tarih, tarihsiz: kart yok
  assert.equal(denemeSonrasi(d512('2026-11-10'), ogr, '2026-12-04'), null);
  assert.equal(denemeSonrasi(d512('2026-12-10'), ogr, '2026-12-04'), null);
  assert.equal(denemeSonrasi(d512(null), ogr, '2026-12-04'), null);
  assert.equal(denemeSonrasi(undefined, ogr, '2026-12-04'), null);
});

test('512: adlar yazısı ve hazır metinler sınırda', () => {
  assert.equal(adlarYazisi([]), '');
  assert.equal(adlarYazisi([{ ad: 'Ali Kaya' }]), 'Ali K.');
  assert.equal(adlarYazisi([{ ad: 'Ali Kaya' }, { ad: 'Banu Er' }, { ad: 'Can Ak' }, { ad: 'Deniz Su' }]), 'Ali K., Banu E. ve 2 kişi daha');
  for (const t of ['dusen', 'girmeyen', 'yukselen'] as const) {
    const s = denemeSonrasiSablonu(t, 'x'.repeat(200));
    assert.ok(s.baslik.length <= NOT_BASLIK_EN_COK && s.metin.length <= NOT_METIN_EN_COK);
  }
});

test('512: haftalık özet hücreleri', () => {
  assert.deepEqual(haftalikHucreler(null), []);
  assert.deepEqual(haftalikHucreler({ grup: 0, ogrenci: 0 }), []);
  const h = haftalikHucreler({ grup: 2, ogrenci: 20, plan_acik: true, plan: { yapilan: 9, toplam: 20 }, ozdeg: { bu: 12, gecen: 15 }, gorusme: { yakin: 3, gecikti: 1 }, mesaj_yeni: 2 });
  assert.deepEqual(h.map((x) => x.id), ['plan', 'ozdeg', 'gorusme', 'mesaj']);
  assert.equal(h[0].deger, '%45');
  assert.equal(h[0].vurgu, true);
  assert.equal(h[1].deger, '12/20');
  assert.equal(h[2].alt, '7 gün içinde · 1 gecikti');
  assert.equal(h[3].vurgu, true);
  const k = haftalikHucreler({ grup: 1, ogrenci: 5, plan_acik: false, plan: null, ozdeg: { bu: 0, gecen: 0 }, gorusme: { yakin: 0, gecikti: 0 }, mesaj_yeni: 0 });
  assert.deepEqual(k.map((x) => x.id), ['ozdeg', 'gorusme', 'mesaj']);
  assert.equal(k.some((x) => x.vurgu), false);
  assert.equal(haftalikHucreler({ grup: 1, ogrenci: 5, plan_acik: true, plan: { yapilan: 0, toplam: 0 } })[0].deger, '–');
});
