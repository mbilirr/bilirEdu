// ============================================================================
// Aşama 462: VELİ İLETİŞİMİ ALT SAYFALARI — tek kural (sayfa, sol menü, tablet ve telefon menüsü).
//  Eskiden sayfanın üstünde iki sıra sekme vardı (Aylık arama / Toplantı randevusu / Öğretmen masası ve
//  Sınıfım / Okul geneli / Size yönlendirilenler). CLAUDE.md 13.5: alt sayfalar menüde, sayfanın üstünde sekme yok.
//  Hangi alt sayfanın olduğu sunucudan gelir (veli_ozet + veli_toplantilar); menü eşzamanlı çizildiği için son bilinen
//  liste burada tutulur. Sayfa her okumada günceller; girişte bir kez önceden okunur (veliMenuYukle).
// ============================================================================
import type { VeliOzet } from './veliArama';
import { masaGunu, type Toplanti } from './veliRandevu';

export type VeliSekme = 'sinifim' | 'okul' | 'gelen' | 'toplanti' | 'masa' | 'notlar';
export const VELI_SEKME_ANAHTARI = 'veli.sekme';
export const VELI_SEKME_AD: Record<VeliSekme, string> = {
  sinifim: 'Sınıfım',
  okul: 'Okul geneli',
  gelen: 'Bana yönlendirilenler', // Aşama 571
  toplanti: 'Veli toplantısı', // Aşama 571
  masa: 'Öğretmen masası',
  notlar: 'Toplantı notları', // Aşama 621
};

/** Görünen alt sayfalar (eski iki sıra sekmenin kuralı aynen: 409 görünümler, 410 toplantı, 412 masa günü)
 *  Aşama 621: "Toplantı notları" (dönem dönem): idare, sınıf öğretmeni ve toplantısı olan öğretmen. */
export function veliSekmeleri(ozet: VeliOzet | null, toplantilar: Toplanti[], bugun: string): VeliSekme[] {
  const gorunum = ozet ? ([ozet.ogretmen && 'sinifim', ozet.idare && 'okul', ozet.hedefler?.length && 'gelen'].filter(Boolean) as VeliSekme[]) : [];
  const toplanti = !!ozet?.idare || toplantilar.length > 0;
  return [
    ...(gorunum.length ? gorunum : toplanti ? [] : (['sinifim'] as VeliSekme[])),
    ...(toplanti ? (['toplanti'] as VeliSekme[]) : []),
    ...(bugun && toplantilar.some((t) => masaGunu(t, bugun)) ? (['masa'] as VeliSekme[]) : []),
    ...(ozet?.idare || ozet?.ogretmen || toplantilar.length > 0 ? (['notlar'] as VeliSekme[]) : []),
  ];
}

let sonListe: VeliSekme[] | null = null;
/** Menü için son bilinen liste (henüz okunmadıysa null: menü alt sayfa açmaz, sayfa açılınca dolar) */
export const veliMenuSekmeleri = (): VeliSekme[] | null => sonListe;
export function veliMenuYaz(l: VeliSekme[]): void {
  sonListe = l;
}

let yukleniyor: Promise<void> | null = null;
/** Girişte bir kez (bölüm açıksa): menü ilk tıklamada alt sayfaları göstersin */
export function veliMenuYukle(): Promise<void> {
  if (sonListe || yukleniyor) return yukleniyor || Promise.resolve();
  yukleniyor = (async () => {
    try {
      const s = await import('../services/veliIletisimService');
      const [ozet, toplantilar] = await Promise.all([s.veliOzet(), s.veliToplantilar()]);
      if (!sonListe) veliMenuYaz(veliSekmeleri(ozet, toplantilar, ozet?.bugun || ''));
    } catch {
      if (!sonListe) veliMenuYaz([]); // okunamadı: menü alt sayfa açmaz, tekrar tekrar istenmez; sayfa açılınca dolar
    } finally {
      yukleniyor = null;
    }
  })();
  return yukleniyor;
}

/** Çıkışta (başka hesap girecek) */
export function veliMenuSifirla(): void {
  sonListe = null;
}
