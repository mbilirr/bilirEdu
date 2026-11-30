// ============================================================================
// Aşama 409: veli iletişimi özeti (tek kaynak: sql/409 veli_ozet). Ana sayfa kartları ve Veli sayfası başlığı kullanır.
//  Canlı: kişinin kendi kayıtları (veli_gorusme / veli_yonlendirme) ve kurum kanalındaki 'veli_kurum' sinyali;
//  ayrıca sekmeye dönünce ve 5 dakikada bir. Bölüm kapalıysa hiç istek atılmaz.
// ============================================================================
import { useCallback, useEffect, useState } from 'react';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import type { VeliOzet } from '../../../lib/veliArama';
import { veliOzet } from '../../../services/veliIletisimService';

const TABLOLAR = ['veli_gorusme', 'veli_yonlendirme', 'veli_kurum'] as const;

/** undefined: okunuyor · null: bölüm yok / SQL kurulu değil */
export function useVeliOzet(aktif: boolean): { ozet: VeliOzet | null | undefined; yenile: () => void } {
  const surum = useTabloSurumu(TABLOLAR, aktif);
  const [ozet, setOzet] = useState<VeliOzet | null | undefined>(aktif ? undefined : null);
  const oku = useCallback(() => {
    if (!aktif) return setOzet(null);
    veliOzet()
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
  return { ozet, yenile: oku };
}
