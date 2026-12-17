// ============================================================================
// Aşama 759: ana sayfa Bursluluk kartının verisi (saf; tests/bursluluk759 sınar)
// ============================================================================
import type { BursSinav } from './tipler';

const IOKBS_AD: Record<string, string> = { basvuru_bas: 'İOKBS başvurusu başlar', basvuru_bit: 'İOKBS başvurusu biter', okul_onay: 'İOKBS okul onayı', sinav: 'İOKBS sınavı', sonuc: 'İOKBS sonucu' };

/** kartta gösterilecek kurum sınavı (en yakın tarihli, kapanmamış) ve İOKBS'nin bugünden sonraki ilk tarihi */
export function bursKartVerisi(liste: BursSinav[], bugun: string) {
  const acik = liste.filter((s) => s.durum !== 'kapandi');
  const kurum = acik.filter((s) => s.tur === 'kurum').sort((a, b) => (a.tarih || '9999').localeCompare(b.tarih || '9999'))[0] || null;
  let iokbs: { ad: string; tarih: string } | null = null;
  for (const s of acik.filter((x) => x.tur === 'iokbs'))
    for (const [k, t] of Object.entries(s.iokbs || {}))
      if (t && t >= bugun && IOKBS_AD[k] && (!iokbs || t < iokbs.tarih)) iokbs = { ad: IOKBS_AD[k], tarih: t };
  return { kurum, iokbs };
}
