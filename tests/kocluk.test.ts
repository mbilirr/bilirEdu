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
