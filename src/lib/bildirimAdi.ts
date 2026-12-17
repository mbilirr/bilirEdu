// ============================================================================
// Aşama 746: bildirimde kurum adı. Telefon/bilgisayar bildiriminin ilk (kalın) satırı kurumun "Bildirim adı"
// (boşsa kurum adı); eski başlık ve metin altında. Sunucudaki kural: api/push.js bildirimPaketi (aynı biçim).
// ============================================================================
export const BILDIRIM_ADI_EN_FAZLA = 12;

/** Bildirimde gösterilecek başlık ve metin; kurumAd boşsa eski biçim aynen */
export function bildirimMetni(baslik: string, metin: string, kurumAd: string): { title: string; body: string } {
  if (!kurumAd) return { title: baslik, body: metin };
  return { title: kurumAd, body: [baslik, metin].filter(Boolean).join('\n') };
}

/** Yazılan adı kaydedilecek biçime getirir (boşluklar tek, baş/son boşluksuz) */
export function bildirimAdiTemizle(ad: string): string {
  return String(ad || '').replace(/\s+/g, ' ').trim();
}
