import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { egitimYiliBasi } from '../../services/kayitKurallari';

// Aşama 639: öğretmen / idare sayfalarında (Mesajlar, Dersler › Notlar) "Geçmiş yılları göster" satırı.
// 595'ten beri bu sayfalar yalnız bu eğitim yılını (1 Ağustos'tan) gösteriyordu. Satır yalnız eski yıl kaydı
// VARSA görünür; basınca bu oturumda eski yıllar da iner (uygulama yeniden açılınca yine yalnız bu yıl).
type Tablo = 'messages' | 'grades' | 'attendance' | 'homeworks'; // Aşama 711: ödevler

export const GecmisYillarSeridi: React.FC<{ tablolar: Tablo[]; id?: string }> = ({ tablolar, id }) => {
  const anahtar = tablolar.join(',');
  const [varMi, setVar] = useState(false);
  const [acik, setAcik] = useState(() => dataService.gecmisYillarGosteriliyor());
  const [mesgul, setMesgul] = useState(false);

  useEffect(() => {
    let iptal = false;
    void dataService.gecmisYilKaydiVarMi(anahtar.split(',') as Tablo[]).then((v) => {
      if (!iptal) setVar(v);
    });
    return () => {
      iptal = true;
    };
  }, [anahtar]);

  if (!varMi && !acik) return null;
  const yil = Number(egitimYiliBasi().slice(0, 4));
  const goster = async () => {
    setMesgul(true);
    try {
      await dataService.gecmisYillariYukle();
      setAcik(true);
    } finally {
      setMesgul(false);
    }
  };

  return (
    <div
      role="status"
      id={id}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg-2"
    >
      <span className="flex items-center gap-1.5 min-w-0">
        <History className="w-4 h-4 shrink-0 text-muted" aria-hidden="true" />
        {acik ? (
          <span>Geçmiş yıllar da gösteriliyor. Uygulama yeniden açılınca yalnız {yil}–{yil + 1} gösterilir.</span>
        ) : (
          <span>
            {yil}–{yil + 1} eğitim yılı gösteriliyor. Önceki yılların kayıtları silinmedi.
          </span>
        )}
      </span>
      {!acik && (
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 ml-auto" disabled={mesgul} onClick={() => void goster()}>
          {mesgul ? 'Yükleniyor…' : 'Geçmiş yılları göster'}
        </button>
      )}
    </div>
  );
};
