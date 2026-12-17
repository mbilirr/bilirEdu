// ============================================================================
// Aşama 761: kayda dönüşüm takibi — durum adları, süzgeçler ve özet sayılar (saf; tests/bursluluk761 sınar)
//  Yalnız sınava girip puan alan DIŞ adaylar takip edilir (SQL burs_kayit_liste ile aynı kural).
// ============================================================================
import type { BursKayitSatiri, KayitDurum } from './tipler';

export const KAYIT_DURUMLARI: Array<{ k: KayitDurum | null; ad: string; ton: string }> = [
  { k: null, ad: 'Aranmadı', ton: 'ui-chip-warning' },
  { k: 'gorusuldu', ad: 'Görüşüldü', ton: 'ui-chip-info' },
  { k: 'kayit_oldu', ad: 'Kayıt oldu', ton: 'ui-chip-success' },
  { k: 'vazgecti', ad: 'Vazgeçti', ton: 'ui-chip-neutral' },
];
export const kayitDurumu = (d: KayitDurum | null) => KAYIT_DURUMLARI.find((x) => x.k === d) || KAYIT_DURUMLARI[0];

export type KayitSuzgec = 'burslu' | 'hepsi' | 'aranmadi' | KayitDurum;
export const KAYIT_SUZGECLERI: Array<{ k: KayitSuzgec; ad: string }> = [
  { k: 'burslu', ad: 'Burs kazananlar' },
  { k: 'hepsi', ad: 'Sınava giren tüm dış adaylar' },
  { k: 'aranmadi', ad: 'Aranmadı' },
  { k: 'gorusuldu', ad: 'Görüşüldü' },
  { k: 'kayit_oldu', ad: 'Kayıt oldu' },
  { k: 'vazgecti', ad: 'Vazgeçti' },
];
export const burslu = (a: Pick<BursKayitSatiri, 'karar_oran'>) => (a.karar_oran ?? 0) > 0;
export function kayitSuz(a: BursKayitSatiri, s: KayitSuzgec): boolean {
  if (s === 'hepsi') return true;
  if (s === 'burslu') return burslu(a);
  if (s === 'aranmadi') return a.kayit_durum === null;
  return a.kayit_durum === s;
}

/** Özet: burs kazanan, kayıt olan (burslu / bursuz), aranmamış burslu, burslu kayıt oranı (%; kazanan yoksa null) */
export function kayitOzeti(l: BursKayitSatiri[]) {
  const b = l.filter(burslu);
  const bk = b.filter((a) => a.kayit_durum === 'kayit_oldu').length;
  return {
    burslu: b.length,
    burslu_kayit: bk,
    bursuz_kayit: l.filter((a) => !burslu(a) && a.kayit_durum === 'kayit_oldu').length,
    aranmadi: b.filter((a) => a.kayit_durum === null && !a.anonim).length,
    oran: b.length ? Math.round((bk / b.length) * 100) : null,
  };
}

/** Telefon bağlantısı: yalnız rakamlar ve baştaki +; boşsa null */
export const telBag = (t: string) => {
  const s = (t || '').replace(/[^\d+]/g, '');
  return s.length >= 7 ? `tel:${s}` : null;
};
