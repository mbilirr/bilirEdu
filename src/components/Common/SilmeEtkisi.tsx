// ============================================================================
// Aşama 662: silme onay penceresinde "bununla birlikte silinecekler" özeti (sql/662)
// Sayılar veritabanından; işlev kurulu değilse hiçbir şey çizilmez (pencere eskisi gibi).
// ============================================================================
import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { etkiSatirlari, silmeEtkisiOku, type EtkiOzeti, type EtkiTur } from '../../services/yonetimService';

export const SilmeEtkisi: React.FC<{ tur: EtkiTur; ids: string[]; id?: string }> = ({ tur, ids, id }) => {
  const [ozet, setOzet] = useState<EtkiOzeti | null | undefined>(undefined);
  const anahtar = ids.join(',');
  useEffect(() => {
    let canli = true;
    setOzet(undefined);
    silmeEtkisiOku(tur, anahtar ? anahtar.split(',') : [])
      .then((o) => canli && setOzet(o))
      .catch(() => canli && setOzet(null));
    return () => {
      canli = false;
    };
  }, [tur, anahtar]);

  if (ozet === null) return null;
  const satir = etkiSatirlari(ozet || null);
  return (
    <div id={id} className="rounded-lg bg-surface-2 px-3 py-2 flex items-start gap-2" aria-live="polite">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-warning-fg" aria-hidden />
      <p className="text-xs text-fg-2 leading-relaxed">
        {ozet === undefined ? (
          'Bağlı kayıtlar sayılıyor…'
        ) : satir.length ? (
          <>
            <span className="font-semibold text-fg">Bununla birlikte silinecek: </span>
            {satir.join(', ')}.
          </>
        ) : (
          'Silinecek bağlı kayıt yok.'
        )}
      </p>
    </div>
  );
};
