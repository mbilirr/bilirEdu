// Aşama 375: kurumun etkinlik durumları (liste ekranları için; anlık güncellenir). 375 kurulu değilse boş harita.
import { useCallback, useEffect, useState } from 'react';
import { dataService } from '../../../services/dataService';
import { durumHaritasi, durumListesi, egitimYili, takvimCanliDinle, yilAraligi, type DurumHaritasi } from '../../../services/akademikTakvimService';

// Aşama 723: bas verilirse o tarihten sonrası okunur (önceki yıl seçilince o yılın durumları da gelir; eskiden yalnız bu yıl)
export function useAktDurumlar(acik = true, bas?: string): DurumHaritasi | null {
  const kurumId = dataService.getMyKurumId();
  const [harita, setHarita] = useState<DurumHaritasi | null>(null);
  const yukle = useCallback(async () => {
    if (!kurumId || !acik) return;
    try {
      setHarita(durumHaritasi(await durumListesi(kurumId, bas || yilAraligi(egitimYili()).bas)));
    } catch {
      setHarita((eski) => eski ?? durumHaritasi([])); // Aşama 723: geçici hatada eldeki durumlar korunur
    }
  }, [kurumId, acik, bas]);
  useEffect(() => {
    if (!acik) setHarita(null);
    else void yukle();
  }, [acik, yukle]);
  useEffect(() => (acik ? takvimCanliDinle(kurumId, () => void yukle()) : undefined), [acik, kurumId, yukle]);
  return harita;
}
