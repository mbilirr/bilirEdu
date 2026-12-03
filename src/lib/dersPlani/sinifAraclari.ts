// ============================================================================
// Aşama 481: Haftam › Derste sınıf araçları — saf işlevler (rastgele öğrenci, gruplar, kısa ad, el sayısı yüzdesi).
// Yalnız öğrenci adı kullanılır; başarı, puan ya da uyarı hiçbir araca girmez.
// ============================================================================

/** "Ayşe Nur Demir" → "Ayşe D." ; tek sözcük olduğu gibi */
export function kisaAd(ad: string): string {
  const p = (ad || '').trim().split(/\s+/).filter(Boolean);
  if (p.length < 2) return p[0] || '';
  return `${p[0]} ${p[p.length - 1].charAt(0).toLocaleUpperCase('tr-TR')}.`;
}

export function karistir<T>(liste: T[], rng: () => number = Math.random): T[] {
  const a = liste.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Havuzdan birini seçer; seçilen havuzdan çıkar (herkes sıra gelene kadar tekrar çağrılmaz). Havuz boşsa null. */
export function rastgeleSec<T>(havuz: T[], rng: () => number = Math.random): { secilen: T | null; kalan: T[] } {
  if (!havuz.length) return { secilen: null, kalan: [] };
  const i = Math.min(havuz.length - 1, Math.floor(rng() * havuz.length));
  return { secilen: havuz[i], kalan: havuz.filter((_, n) => n !== i) };
}

/** Listeyi en çok `boyut` kişilik, boyları en fazla 1 fark eden rastgele gruplara böler */
export function gruplaBol<T>(liste: T[], boyut: number, rng: () => number = Math.random): T[][] {
  const b = Math.max(2, Math.floor(boyut) || 2);
  if (!liste.length) return [];
  const sayi = Math.ceil(liste.length / b);
  const gruplar: T[][] = Array.from({ length: sayi }, () => []);
  karistir(liste, rng).forEach((x, i) => gruplar[i % sayi].push(x));
  return gruplar;
}

/** El sayısı: seçenek başına yüzde (toplam 0 ise hepsi 0) */
export function yuzdeler(sayilar: number[]): number[] {
  const t = sayilar.reduce((a, b) => a + b, 0);
  return sayilar.map((n) => (t ? Math.round((n / t) * 100) : 0));
}
