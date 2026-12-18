// ============================================================================
// Aşama 762: ana ekrana eklenen uygulamanın adı kurumun adı. iPhone bildirimde "<ad> sitesinden" yazar,
// Android/bilgisayar da bu adı kullanır; ad, uygulama ana ekrana EKLENİRKEN okunur (önceden eklenmişler değişmez).
// Girişte kurum adı (İSABET ORTAOKULU → İsabet Ortaokulu), girişsiz/kurumsuz "biliredu".
// Uygulama tanımı kuruma göre sunucudan gelir: api/push.js ?uygulama=<ad> (public/manifest.json ile aynı içerik).
// ============================================================================
import { baslikYaz } from './baslik';

export const GENEL_AD = 'biliredu';

/** Kurum adından uygulama adı: tamamı büyük harfse Türkçe başlık yazımına çevrilir, değilse aynen */
export function uygulamaAdi(kurumAdi: string): string {
  const t = String(kurumAdi || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!t) return GENEL_AD;
  return t === t.toLocaleUpperCase('tr') && /\p{L}/u.test(t) ? baslikYaz(t.toLocaleLowerCase('tr')) : t;
}

/** Sayfadaki uygulama adını ve uygulama tanımı bağlantısını günceller (aynıysa dokunmaz) */
export function uygulamaAdiniUygula(kurumAdi: string): void {
  if (typeof document === 'undefined') return;
  const ad = uygulamaAdi(kurumAdi);
  for (const n of ['apple-mobile-web-app-title', 'application-name']) {
    const m = document.querySelector<HTMLMetaElement>(`meta[name="${n}"]`);
    if (m && m.content !== ad) m.content = ad;
  }
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  const href = ad === GENEL_AD ? '/manifest.json' : `/api/push?uygulama=${encodeURIComponent(ad)}`;
  if (link && link.getAttribute('href') !== href) link.setAttribute('href', href);
}
