// ============================================================================
// Aşama 483: Haftam › "Ders bitince" Ödev ver / Oyunla pekiştir — hedef sayfayı önceden doldurmak için kısa ömürlü köprü.
// Veri yalnız bellekte ve 20 saniye geçerlidir; hedef sayfa açılırken okur (sayfa zaten açıksa da). Sunucuya ya da cihaz depolamasına yazılmaz.
// ============================================================================
export interface OdevHazir {
  classId: string;
  subject: string;
  title: string;
  outcomes: string[];
}
const OMUR_MS = 20000;
// Aşama 718 (B17-04): ödev köprüsü 2 dakika (Ödevler sayfası yavaş ağda ilk kez yüklenirken 20 sn doluyordu; form
// açılınca odevHazirTemizle ile silinir, yani bir kez kullanılır)
const ODEV_OMUR_MS = 120000;
let odev: (OdevHazir & { at: number }) | null = null;
let oyun: { ara: string; at: number } | null = null;

export function odevHazirla(v: OdevHazir): void {
  odev = { ...v, at: Date.now() };
}
/** Hazırlanmış ödev bilgisi (süresi dolmadıysa); okunduğunda silinmez, form açılınca odevHazirTemizle çağrılır */
export function odevHazirOku(): OdevHazir | null {
  return odev && Date.now() - odev.at <= ODEV_OMUR_MS ? odev : null;
}
export function odevHazirTemizle(): void {
  odev = null;
}

export function oyunAraHazirla(ara: string): void {
  oyun = { ara, at: Date.now() };
}
export function oyunAraAl(): string | null {
  if (!oyun || Date.now() - oyun.at > OMUR_MS) return null;
  const a = oyun.ara;
  oyun = null;
  return a;
}
