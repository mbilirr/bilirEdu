// ============================================================================
// Aşama 481: Haftam › Derste durumu — ders süresi (ders saatinden sayılır, duraklatılabilir) ve cihazda saklanan durum
// (adım, "zorlandı" dokunuşları, süre). Saf işlevler; saklama yalnız bu cihazın localStorage'ı, sunucuya hiçbir şey gitmez.
// ============================================================================
export interface SureDurumu {
  /** önceki bölümlerde biriken süre (ms) */
  toplam: number;
  /** şu an akan bölümün başladığı an (ms); duraklatıldıysa null */
  devam: number | null;
}

export const gecenMs = (s: SureDurumu, simdi: number): number => s.toplam + (s.devam != null ? Math.max(0, simdi - s.devam) : 0);

export const duraklat = (s: SureDurumu, simdi: number): SureDurumu => (s.devam == null ? s : { toplam: gecenMs(s, simdi), devam: null });
export const devamEt = (s: SureDurumu, simdi: number): SureDurumu => (s.devam == null ? { toplam: s.toplam, devam: simdi } : s);

/** "08:30" / "8.30" → gün başından dakika; geçersizse null */
export function saatDakika(metin: string | null | undefined): number | null {
  const m = /^\s*(\d{1,2})[:.](\d{2})/.exec(metin || '');
  if (!m) return null;
  const s = Number(m[1]);
  const d = Number(m[2]);
  return s < 24 && d < 60 ? s * 60 + d : null;
}

/**
 * Süre nereden başlasın: ders saati bugünse ve şimdi dersin içindeyse (başlangıçtan en çok dersDk dakika sonra)
 * süre ders saatinden sayılır; değilse şimdiden başlar.
 */
export function sureBaslangic(simdi: Date, bas: string | null | undefined, dersDk: number, saatinden: boolean): SureDurumu {
  const t = simdi.getTime();
  const b = saatinden ? saatDakika(bas) : null;
  if (b != null) {
    const gecen = simdi.getHours() * 60 + simdi.getMinutes() - b;
    if (gecen >= 0 && gecen <= dersDk) return { toplam: gecen * 60000 + simdi.getSeconds() * 1000, devam: t };
  }
  return { toplam: 0, devam: t };
}

export interface KayitliDers {
  tarih: string; // yerel gün (yyyy-aa-gg); başka güne ait kayıt yok sayılır
  k: number;
  dokunus: Record<string, number>;
  sure: SureDurumu;
}
const yerelGun = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dersAnahtariKayit = (anahtar: string) => `haftam.derste.${anahtar}`;

export function kayitOku(anahtar: string | undefined, simdi = new Date()): KayitliDers | null {
  if (!anahtar) return null;
  try {
    const v = JSON.parse(window.localStorage.getItem(dersAnahtariKayit(anahtar)) || 'null') as KayitliDers | null;
    if (!v || v.tarih !== yerelGun(simdi) || typeof v.k !== 'number' || !v.sure) return null;
    return v;
  } catch {
    return null;
  }
}
export function kayitYaz(anahtar: string | undefined, v: Omit<KayitliDers, 'tarih'>, simdi = new Date()) {
  if (!anahtar) return;
  try {
    window.localStorage.setItem(dersAnahtariKayit(anahtar), JSON.stringify({ ...v, tarih: yerelGun(simdi) }));
  } catch {
    /* depolama kapalı: durum yalnız bu açılışta tutulur */
  }
}
export function kayitSil(anahtar: string | undefined) {
  if (!anahtar) return;
  try {
    window.localStorage.removeItem(dersAnahtariKayit(anahtar));
  } catch {
    /* önemsiz */
  }
}

/** Hazırlık işaretleri ("Derse girmeden"): ders bazında cihazda saklanır */
export const hazirlikAnahtari = (planId: string, dersNo: number) => `haftam.hazir.${planId}.${dersNo}`;
export function hazirlikOku(anahtar: string): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(anahtar) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function hazirlikYaz(anahtar: string, liste: string[]) {
  try {
    window.localStorage.setItem(anahtar, JSON.stringify(liste));
  } catch {
    /* önemsiz */
  }
}
