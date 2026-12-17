// ============================================================================
// Aşama 628: DENEME KARNELERİNİN TEK RENK KAYNAĞI (B · Orman ve mandalina)
// Ekran (KarneTasarim.tsx + karneB.css) ve bütün karne PDF'leri (karnePdf, karnePdfB, tekSayfaPdf, veliSayfaPdf)
// renklerini yalnız buradan alır. Kural: yeşil = iyi / öğrenci, mandalina = dikkat, arası nötr.
// Kurum logosunun rengi yalnız başlıktaki ince şeritte ve logo kutusunda kalır (Mustafa 8 Ara).
// Paletler renk körlüğü sınamasından geçti (OKLab; renk körü gözde en az 8, normal gözde en az 15 fark).
// ============================================================================
export type RGB = [number, number, number];

export type KarnePalet = {
  zemin: RGB;
  kart: RGB;
  yazi: RGB;
  yazi2: RGB;
  soluk: RGB;
  cizgi: RGB;
  izgara: RGB;
  /** öğrenci / ana seri ve olumlu */
  ana: RGB;
  anaZ: RGB;
  /** dikkat (mandalina) */
  vurgu: RGB;
  vurguZ: RGB;
  /** dikkat yazısı (okunur koyu mandalina) */
  vurguYazi: RGB;
  /** karşılaştırma çizgisi (sınıf / kurum ortalaması) */
  ort: RGB;
  /** yanlış cevap ve kritik */
  kotu: RGB;
};

/** Açık tema ve PDF (kâğıt) */
export const KB_ACIK: KarnePalet = {
  zemin: [238, 243, 238],
  kart: [255, 255, 255],
  yazi: [16, 36, 27],
  yazi2: [49, 70, 60],
  soluk: [95, 114, 104],
  cizgi: [221, 231, 223],
  izgara: [230, 238, 232],
  ana: [18, 133, 90],
  anaZ: [223, 242, 232],
  vurgu: [239, 125, 34],
  vurguZ: [253, 233, 220],
  vurguYazi: [168, 72, 10],
  ort: [150, 170, 158],
  kotu: [194, 65, 12],
};
/** Koyu tema (ekran) */
export const KB_KOYU: KarnePalet = {
  zemin: [10, 15, 12],
  kart: [20, 27, 22],
  yazi: [234, 244, 238],
  yazi2: [200, 214, 205],
  soluk: [147, 168, 155],
  cizgi: [36, 48, 42],
  izgara: [27, 36, 30],
  ana: [63, 174, 124],
  anaZ: [24, 52, 39],
  vurgu: [224, 128, 47],
  vurguZ: [56, 38, 24],
  vurguYazi: [240, 162, 94],
  ort: [80, 98, 88],
  kotu: [240, 145, 90],
};

/** Seviye renkleri (Başarılı %70+ · Tekrar %50-69 · Takviye %30-49 · Kritik %30 altı): yeşilden mandalinaya tek yön.
 *  Açık tonlar her zaman yüzde/etiketle birlikte gösterilir (renk tek başına bilgi taşımaz). */
export const SEVIYE_ACIK = { iyi: [18, 133, 90] as RGB, tekrar: [111, 191, 148] as RGB, etut: [240, 163, 94] as RGB, kritik: [194, 65, 12] as RGB };
export const SEVIYE_KOYU = { iyi: [63, 174, 124] as RGB, tekrar: [42, 125, 88] as RGB, etut: [154, 90, 42] as RGB, kritik: [224, 128, 47] as RGB };
/** Seviye rengi açık (yumuşak) zemin olarak: ısı hücresi, çip */
export const SEVIYE_ZEMIN_ACIK = { iyi: [191, 227, 207] as RGB, tekrar: [227, 241, 232] as RGB, etut: [251, 224, 200] as RGB, kritik: [243, 178, 122] as RGB };
export const SEVIYE_ZEMIN_KOYU = { iyi: [31, 74, 54] as RGB, tekrar: [30, 50, 40] as RGB, etut: [74, 53, 39] as RGB, kritik: [110, 62, 30] as RGB };

/** Ders renkleri (B ile çakışmaz: yeşil ve mandalinadan ayrışır; Haftam'daki Türkçe, Matematik, Fen, İngilizce korunur) */
export const DERS_ACIK: Record<string, RGB> = {
  tr: [223, 66, 111],
  sos: [157, 105, 0],
  din: [137, 57, 96],
  ing: [145, 87, 237],
  mat: [31, 42, 68], // Aşama 741: Matematik lacivert (Mustafa 17 Ara; eski mavi #2b5d9d). Sitenin vurgu laciverti --color-brand
  fen: [28, 161, 197],
};
export const DERS_KOYU: Record<string, RGB> = {
  tr: [170, 66, 92],
  sos: [138, 122, 16],
  din: [242, 33, 148],
  ing: [162, 129, 245],
  mat: [219, 227, 242], // Aşama 741: koyu temada lacivertin açık tonu (--color-brand koyu); eski mavi #2e67e9
  fen: [0, 135, 163],
};
/** Tanımsız ders (5-7 seçmeli vb.) için yedek renkler */
export const DERS_YEDEK: RGB[] = [
  [95, 114, 104],
  [120, 80, 150],
  [30, 120, 120],
];

/** Puan aralığı / yüzdelik dilim dağılımı: koyu yeşilden mandalinaya (yüksek = koyu yeşil) */
export const DAGILIM_ACIK: RGB[] = [
  [18, 133, 90],
  [108, 196, 154],
  [191, 227, 207],
  [227, 233, 228],
  [243, 178, 122],
  [224, 118, 31],
];
export const DAGILIM_KOYU: RGB[] = [
  [63, 174, 124],
  [42, 125, 88],
  [31, 74, 54],
  [38, 48, 42],
  [154, 90, 42],
  [217, 118, 42],
];
/** Dağılım hücresindeki sayının rengi: koyu dolgu üstünde açık yazı */
export const dagilimYazi = (i: number, n: number, koyu = false): RGB => (i === 0 || i === n - 1 ? (koyu ? KB_KOYU.zemin : [255, 255, 255]) : koyu ? KB_KOYU.yazi : KB_ACIK.yazi);
/** n aralık için dağılım renkleri (ölçek iki uçtan tutulur) */
export function dagilimRenkleri(n: number, koyu = false): RGB[] {
  const s = koyu ? DAGILIM_KOYU : DAGILIM_ACIK;
  if (n >= s.length) return s.slice();
  if (n <= 1) return [s[0]];
  return Array.from({ length: n }, (_, i) => s[Math.round((i * (s.length - 1)) / (n - 1))]);
}

/** Tema koyu mu (ekran). PDF her zaman açık paleti kullanır. */
export const temaKoyu = () => typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
export const palet = (koyu = temaKoyu()): KarnePalet => (koyu ? KB_KOYU : KB_ACIK);
