// ============================================================================
// Aşama 456: talep özeti (tek kaynak: sql/456 talep_ozet). Ana sayfa kartı ve Talepler sayfası kullanır.
//  Canlı: kişinin kendi kanalındaki 'talep' ve kurum kanalındaki 'talep_kurum' sinyali; ayrıca sekmeye dönünce ve
//  5 dakikada bir. Bölüm kapalıysa hiç istek atılmaz.
// ============================================================================
import { useCallback, useEffect, useState } from 'react';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import type { TalepOzet } from '../../../lib/talep';
import { talepOzet } from '../../../services/talepService';

const TABLOLAR = ['talep', 'talep_kurum'] as const;

/** undefined: okunuyor · null: bölüm yok / SQL kurulu değil */
export function useTalepOzet(aktif: boolean): { ozet: TalepOzet | null | undefined; yenile: () => void; surum: number } {
  const surum = useTabloSurumu(TABLOLAR, aktif);
  const [ozet, setOzet] = useState<TalepOzet | null | undefined>(aktif ? undefined : null);
  const oku = useCallback(() => {
    if (!aktif) return setOzet(null);
    talepOzet()
      .then(setOzet)
      .catch(() => setOzet((o) => (o === undefined ? null : o))); // okunamazsa eldeki kalır; ilk okumada kart çizilmez
  }, [aktif]);
  useEffect(() => {
    oku();
  }, [oku, surum]);
  useEffect(() => {
    if (!aktif) return;
    const gorunur = () => document.visibilityState === 'visible' && oku();
    document.addEventListener('visibilitychange', gorunur);
    const t = setInterval(gorunur, 5 * 60_000);
    return () => {
      document.removeEventListener('visibilitychange', gorunur);
      clearInterval(t);
    };
  }, [aktif, oku]);
  return { ozet, yenile: oku, surum };
}
