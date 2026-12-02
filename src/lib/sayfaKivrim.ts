// ============================================================================
// Aşama 472: KÖŞEDEN SAYFA ÇEVİRME GEOMETRİSİ (saf hesap; okuyucu ve test kullanır)
//
// Çeviri uzayı (T): cilt x = 0, sayfanın dış kenarı x = W, üst y = 0, alt y = H. Tutulan köşe C = (W, 0) ya da (W, H).
// Parmak (P) köşeyi sürükler; katlanma çizgisi C ile P'nin orta dikmesidir. Çizginin köşe tarafı kalkmış kısımdır:
//  • ön yüz yalnız katlanmamış tarafta görünür (clip-path çokgeni),
//  • kalkan kısım çizgiye göre yansır ve arka yüzü (sonraki sayfa) gösterir: arka içerik → kutu dönüşümü bir döndürme
//    + öteleme (iki yansımanın bileşkesi), yani yazı ters dönmez,
//  • alttaki sayfa köşe tarafında görünür; gölgeler katlanma çizgisinden çizilir.
// Sağ sayfa (ileri) için içerik ve kutu T ile aynı eksende; sol sayfa (geri) için kutu ve ön yüz aynalanır (x → W − x).
// ============================================================================

export interface Nokta {
  x: number;
  y: number;
}
/** CSS matrix(a, b, c, d, e, f): x' = a·x + c·y + e, y' = b·x + d·y + f */
export interface Afin {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}
export interface Cizgi {
  nokta: Nokta;
  /** derece: bu açıyla döndürülen bir şeridin +y ekseni katlanma çizgisinden KÖŞE (kalkan) tarafına bakar.
   *  Aynalı çerçevelerde de doğru taraf (ışık / gölge geçişi hangi yöne aksın) bu açıdan okunur. */
  aci: number;
}
export interface Kivrim {
  P: Nokta; // sınırlanmış parmak noktası (T)
  onKirp: Nokta[]; // ön yüz içerik koordinatında görünür çokgen
  arkaKirp: Nokta[]; // arka yüz içerik koordinatında görünür çokgen
  arkaMatris: Afin; // arka içerik → kutu
  katOn: Cizgi; // katlanma çizgisi ön yüz koordinatında
  katArka: Cizgi; // arka yüz koordinatında
  katKutu: Cizgi; // kutu (alttaki sayfa) koordinatında
  ilerleme: number; // 0 (köşe yerinde) … 1 (tam çevrildi)
}

const BIRIM: Afin = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const ayna = (W: number): Afin => ({ a: -1, b: 0, c: 0, d: 1, e: W, f: 0 });
export const uygula = (m: Afin, p: Nokta): Nokta => ({ x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f });
const yonUygula = (m: Afin, v: Nokta): Nokta => ({ x: m.a * v.x + m.c * v.y, y: m.b * v.x + m.d * v.y });
/** önce n, sonra m */
export const bilesik = (m: Afin, n: Afin): Afin => ({
  a: m.a * n.a + m.c * n.b,
  b: m.b * n.a + m.d * n.b,
  c: m.a * n.c + m.c * n.d,
  d: m.b * n.c + m.d * n.d,
  e: m.a * n.e + m.c * n.f + m.e,
  f: m.b * n.e + m.d * n.f + m.f,
});
/** F noktasından geçen, (dx, dy) yönlü çizgiye göre yansıma */
function yansima(F: Nokta, dx: number, dy: number): Afin {
  const t = Math.atan2(dy, dx);
  const c2 = Math.cos(2 * t);
  const s2 = Math.sin(2 * t);
  return { a: c2, b: s2, c: s2, d: -c2, e: F.x - (c2 * F.x + s2 * F.y), f: F.y - (s2 * F.x - c2 * F.y) };
}
/** Sutherland–Hodgman: çokgenin taraf(X) ≥ 0 olan kısmı */
export function yarimDuzlemKirp(cokgen: Nokta[], taraf: (p: Nokta) => number): Nokta[] {
  const out: Nokta[] = [];
  for (let i = 0; i < cokgen.length; i++) {
    const A = cokgen[i];
    const B = cokgen[(i + 1) % cokgen.length];
    const a = taraf(A);
    const b = taraf(B);
    if (a >= 0) out.push(A);
    if ((a >= 0) !== (b >= 0)) {
      const t = a / (a - b);
      out.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t });
    }
  }
  return out;
}

/** Kâğıt yırtılmaz: P, aynı kenardaki cilt noktasına en çok W, karşı cilt köşesine en çok köşegen uzaklıkta kalır */
export function sinirla(P: Nokta, W: number, H: number, ust: boolean): Nokta {
  const cy = ust ? 0 : H;
  let p = { ...P };
  const yakin = { x: 0, y: cy };
  const uzak = { x: 0, y: H - cy };
  const kosegen = Math.hypot(W, H);
  const icine = (m: Nokta, r: number) => {
    const dx = p.x - m.x;
    const dy = p.y - m.y;
    const u = Math.hypot(dx, dy);
    if (u > r) p = { x: m.x + (dx / u) * r, y: m.y + (dy / u) * r };
  };
  icine(yakin, W);
  icine(uzak, kosegen);
  return p;
}

/**
 * @param P parmak (T uzayında, sınırlanmamış)
 * @param ust üst köşeden mi tutuldu
 * @param sol sol sayfa (geri çevirme): kutu ve ön yüz aynalı; arka yüz (önceki sağ sayfa) T ile aynı eksende
 */
export function kivrimHesapla(Pham: Nokta, W: number, H: number, ust: boolean, sol: boolean): Kivrim | null {
  const C = { x: W, y: ust ? 0 : H };
  const P = sinirla(Pham, W, H, ust);
  const vx = C.x - P.x;
  const vy = C.y - P.y;
  const u = Math.hypot(vx, vy);
  if (u < 0.5) return null; // köşe yerinde: kıvrım yok
  const n = { x: vx / u, y: vy / u }; // köşeye bakan normal
  const F = { x: (C.x + P.x) / 2, y: (C.y + P.y) / 2 }; // katlanma çizgisi üstünde
  const d = { x: -n.y, y: n.x }; // çizginin yönü
  const sayfa: Nokta[] = [
    { x: 0, y: 0 },
    { x: W, y: 0 },
    { x: W, y: H },
    { x: 0, y: H },
  ];
  const kosede = (X: Nokta) => (X.x - F.x) * n.x + (X.y - F.y) * n.y;
  const duz = yarimDuzlemKirp(sayfa, (X) => -kosede(X));
  const kalkan = yarimDuzlemKirp(sayfa, kosede);

  const R = yansima(F, d.x, d.y);
  const onHarita = sol ? ayna(W) : BIRIM; // ön içerik ↔ T (kendi tersi)
  const arkaHarita = sol ? BIRIM : ayna(W); // arka içerik → T
  const kutuHarita = sol ? ayna(W) : BIRIM; // T → kutu
  const arkaMatris = bilesik(kutuHarita, bilesik(R, arkaHarita));
  const cizgi = (m: Afin): Cizgi => {
    const nv = yonUygula(m, n); // köşeye bakan normal bu çerçevede
    return { nokta: uygula(m, F), aci: (Math.atan2(-nv.x, nv.y) * 180) / Math.PI };
  };
  return {
    P,
    onKirp: duz.map((p) => uygula(onHarita, p)),
    arkaKirp: kalkan.map((p) => uygula(arkaHarita, p)),
    arkaMatris,
    katOn: cizgi(onHarita),
    katArka: cizgi(arkaHarita),
    katKutu: cizgi(kutuHarita),
    ilerleme: Math.min(1, Math.max(0, (W - P.x) / (2 * W))),
  };
}

/** Ok / tuş / bırakma animasyonunda köşenin izlediği yol: düz çizgi + kalkış (köşe sayfadan yukarı / aşağı kavis çizer) */
export function yolNoktasi(bas: Nokta, son: Nokta, t: number, H: number, ust: boolean): Nokta {
  const kalkis = Math.sin(Math.PI * t) * H * 0.14 * (ust ? 1 : -1);
  return { x: bas.x + (son.x - bas.x) * t, y: bas.y + (son.y - bas.y) * t + kalkis };
}

/**
 * Bırakınca sayfa tamamlansın mı? Hızlı fırlatma kararı belirler (tamamlanma yönünde ya da tersine);
 * yavaş bırakışta yarı kuralı. hiz: tamamlanma yönündeki hız (px/ms), gidilen: 0…1.
 */
export const FIRLATMA_HIZI = 0.45;
export function birakmaKarari(gidilen: number, hiz: number): boolean {
  if (hiz > FIRLATMA_HIZI) return true;
  if (hiz < -FIRLATMA_HIZI) return false;
  return gidilen > 0.5;
}

export const cssMatris = (m: Afin) => `matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})`;
export const cssCokgen = (p: Nokta[]) => (p.length < 3 ? 'polygon(0 0,0 0,0 0)' : `polygon(${p.map((q) => `${q.x.toFixed(2)}px ${q.y.toFixed(2)}px`).join(',')})`);
