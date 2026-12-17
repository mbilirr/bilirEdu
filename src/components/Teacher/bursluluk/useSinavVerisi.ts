// ============================================================================
// Aşama 754: Belgeler ve Sınav günü sayfaları için seçili sınavın adayları + salonları (tek okuma, birlikte yenilenir)
// ============================================================================
import { useCallback, useEffect, useState } from 'react';
import type { BursAday, BursSalon } from '../../../lib/bursluluk/tipler';
import { bursAdaylar, bursSalonlar } from '../../../services/burslulukService';

export function useSinavVerisi(sinavId: string | undefined) {
  const [veri, setVeri] = useState<{ adaylar: BursAday[]; salonlar: BursSalon[] } | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const oku = useCallback(() => {
    if (!sinavId) return;
    return Promise.all([bursAdaylar(sinavId), bursSalonlar(sinavId)])
      .then(([adaylar, salonlar]) => {
        setVeri({ adaylar, salonlar });
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Adaylar okunamadı.'));
  }, [sinavId]);
  useEffect(() => {
    setVeri(null);
    void oku();
  }, [oku]);
  return { veri, setVeri, hata, oku };
}
