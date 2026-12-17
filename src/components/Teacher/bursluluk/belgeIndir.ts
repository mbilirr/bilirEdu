// ============================================================================
// Aşama 754: belge indirme yardımcıları (PDF parçası yalnız düğmeye basılınca iner)
// ============================================================================
import { getKurumBrand } from '../../../lib/kurumBrand';
import { adaySinifi, belgeSirasi, dosyaAdi, type BursAday, type BursSalon, type BursSinav } from '../../../lib/bursluluk/tipler';
import type { BelgeAday, BelgeSinav } from '../../../lib/bursluluk/belgePdf';

export const belgeSinavi = (s: BursSinav): BelgeSinav => ({
  id: s.id,
  ad: s.ad,
  yil: s.yil,
  tarih: s.tarih,
  saat: s.saat,
  sure_dk: s.sure_dk,
  bina: s.bina,
  kurallar: s.kurallar,
  valilik_tarih: s.valilik_tarih,
  valilik_sayi: s.valilik_sayi,
  bursluluk: true,
});

export const belgeAdayi = (a: BursAday): BelgeAday => ({ aday_no: a.aday_no, ad_soyad: a.ad_soyad, okul: a.okul, sinif: adaySinifi(a), salon: a.salon, sira: a.sira });

const kurum = () => {
  const b = getKurumBrand();
  return { ad: b.name, logo: b.logo };
};

export async function belgeleriIndir(s: BursSinav, adaylar: BursAday[], salonlar: BursSalon[], ek = '') {
  const { girisBelgesiPdf } = await import('../../../lib/bursluluk/belgePdf');
  const sira = new Map(salonlar.map((l, i) => [l.id, i]));
  const liste = belgeSirasi(adaylar, sira).map(belgeAdayi);
  const ad = liste.length === 1 ? `Giris_Belgesi_${liste[0].aday_no}` : `Giris_Belgeleri_${dosyaAdi(s.ad)}${ek ? `_${dosyaAdi(ek)}` : ''}`;
  await girisBelgesiPdf(belgeSinavi(s), liste, kurum(), `${ad}.pdf`);
}

export async function salonListesiIndir(tur: 'kapi' | 'imza', s: BursSinav, adaylar: BursAday[], salonlar: BursSalon[]) {
  const { salonListesiPdf } = await import('../../../lib/bursluluk/belgePdf');
  const liste = salonlar
    .map((l) => ({
      ad: l.ad,
      gozetmen: l.gozetmen,
      adaylar: adaylar
        .filter((a) => a.salon_id === l.id)
        .sort((x, y) => (x.sira ?? 0) - (y.sira ?? 0))
        .map(belgeAdayi),
    }))
    .filter((l) => l.adaylar.length);
  const ek = salonlar.length === 1 ? `_${dosyaAdi(salonlar[0].ad)}` : '';
  await salonListesiPdf(tur, s, liste, kurum(), `${tur === 'kapi' ? 'Kapi_Listesi' : 'Imza_Listesi'}_${dosyaAdi(s.ad)}${ek}.pdf`);
}
