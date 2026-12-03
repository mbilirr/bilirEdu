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
