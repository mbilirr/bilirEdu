// Aşama 472: köşeden sayfa çevirme geometrisi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kivrimHesapla, uygula, sinirla, birakmaKarari } from '../src/lib/sayfaKivrim';

const W = 400;
const H = 560;
const yakin = (a: number, b: number) => Math.abs(a - b) < 1e-6;

test('köşe yerindeyken kıvrım yok', () => {
  assert.equal(kivrimHesapla({ x: W, y: H }, W, H, false, false), null);
});

test('arka yüz katlanma çizgisinde ön yüzle buluşur (kâğıt kopmaz)', () => {
  const k = kivrimHesapla({ x: 250, y: 470 }, W, H, false, false)!;
  // çizgi üstündeki bir T noktası: ön içerikte aynı nokta, arka içerikte aynalı nokta; arka matris onu aynı yere götürmeli
  const F = k.katKutu.nokta;
  const arkaIcerik = { x: W - F.x, y: F.y }; // arka içerik → T aynası
  const ekranda = uygula(k.arkaMatris, arkaIcerik);
  assert.ok(yakin(ekranda.x, F.x) && yakin(ekranda.y, F.y));
});

test('köşe parmağın olduğu yere gider', () => {
  const P = { x: 120, y: 500 };
  const k = kivrimHesapla(P, W, H, false, false)!;
  // arka içerikte köşenin karşılığı: T(W,H) → arka içerik (0,H); ekranda P'ye düşmeli
  const ekranda = uygula(k.arkaMatris, { x: 0, y: H });
  assert.ok(yakin(ekranda.x, k.P.x) && yakin(ekranda.y, k.P.y));
});

test('arka yüz aynalanmaz (döndürme, yansıma değil)', () => {
  const m = kivrimHesapla({ x: 200, y: 400 }, W, H, false, false)!.arkaMatris;
  assert.ok(m.a * m.d - m.b * m.c > 0); // determinant +1
  const g = kivrimHesapla({ x: 200, y: 400 }, W, H, true, true)!.arkaMatris;
  assert.ok(g.a * g.d - g.b * g.c > 0);
});

test('tam çevrilince kalkan kısım bütün sayfa, ilerleme 1', () => {
  const k = kivrimHesapla({ x: -W, y: H }, W, H, false, false)!;
  assert.equal(k.ilerleme, 1);
  assert.ok(k.onKirp.length === 0 || k.onKirp.every((p) => yakin(p.x, 0)));
});

test('kâğıt yırtılmaz: P aynı kenardaki cilt noktasından en çok W uzakta', () => {
  const p = sinirla({ x: -900, y: 900 }, W, H, false);
  assert.ok(Math.hypot(p.x - 0, p.y - H) <= W + 1e-6);
});

test('ışık şeridinin +y yönü her çerçevede köşe (kalkan) tarafına bakar', () => {
  const P = { x: 220, y: 430 };
  for (const sol of [false, true]) {
    const k = kivrimHesapla(P, W, H, false, sol)!;
    const yon = (c: { aci: number }) => {
      const t = (c.aci * Math.PI) / 180;
      return { x: -Math.sin(t), y: Math.cos(t) }; // şeridin +y ekseni
    };
    // kutu çerçevesinde köşe: sağ sayfada (W,H), sol sayfada aynası (0,H)
    const kose = sol ? { x: 0, y: H } : { x: W, y: H };
    const v = yon(k.katKutu);
    const F = k.katKutu.nokta;
    assert.ok((kose.x - F.x) * v.x + (kose.y - F.y) * v.y > 0);
  }
});

test('bırakma: hızlı fırlatma kısa mesafede de tamamlar, ters fırlatma geri yatırır, yavaşta yarı kuralı', () => {
  assert.equal(birakmaKarari(0.2, 1.2), true);
  assert.equal(birakmaKarari(0.8, -1.2), false);
  assert.equal(birakmaKarari(0.3, 0.1), false);
  assert.equal(birakmaKarari(0.6, 0.1), true);
});
