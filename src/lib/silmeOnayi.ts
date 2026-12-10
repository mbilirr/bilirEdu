// ============================================================================
// Aşama 683: "Önce arşiv, sonra kalıcı sil" — kalıcı silme için yazılı onay ve arşiv süresi
// Kalıcı silme düğmesi, kişinin adı (toplu silmede SİL) yazılmadan açılmaz. Büyük/küçük harf, Türkçe İ/ı,
// baştaki/sondaki ve aradaki fazla boşluk fark etmez. Arşivde 30 günü geçenler ayrıca listelenir; silme ELLE yapılır.
// ============================================================================
export const TOPLU_ONAY = 'SİL';
export const ARSIV_GUN = 30;

const sade = (s: string) => (s || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleUpperCase('tr-TR');

/** Yazılan metin beklenenle eşleşiyor mu (beklenen boşsa onay gerekmez) */
export function onayEslesir(yazilan: string, beklenen: string | undefined | null): boolean {
  const b = sade(beklenen || '');
  if (!b) return true;
  return sade(yazilan) === b;
}

/** Arşive alınma tarihinden bu yana geçen tam gün (tarih yoksa/bozuksa null) */
export function arsivGunu(tarih: string | null | undefined, simdi: number = Date.now()): number | null {
  if (!tarih) return null;
  const t = Date.parse(tarih);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((simdi - t) / 86_400_000));
}

/** Arşivde ARSIV_GUN günü geçti mi */
export function arsivSuresiDoldu(tarih: string | null | undefined, simdi: number = Date.now()): boolean {
  const g = arsivGunu(tarih, simdi);
  return g !== null && g >= ARSIV_GUN;
}
