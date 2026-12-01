// ============================================================================
// Aşama 456: TALEPLERİM — kişinin kendi talepleri (en yeni 200). Durum canlı değişir (onay, red, tamamlandı).
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { EmptyState } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import type { Talep } from '../../../lib/talep';
import { taleplerim } from '../../../services/talepService';
import { TalepSatiri } from './TalepSatiri';

export const Taleplerim: React.FC<{ surum: number; onYeni: () => void }> = ({ surum, onYeni }) => {
  const [liste, setListe] = useState<Talep[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const oku = useCallback(() => {
    taleplerim()
      .then((l) => {
        setListe(l);
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Talepleriniz okunamadı.'));
  }, []);
  useEffect(() => {
    oku();
  }, [oku, surum]);
  const sayfa = usePagedList(liste || [], liste ? liste.length : 0);

  if (hata && !liste) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!liste) return <Yukleniyor metin="Talepleriniz yükleniyor…" />;
  if (!liste.length)
    return (
      <div className="ui-card">
        <EmptyState
          icon={ClipboardList}
          title="Henüz talebiniz yok"
          description="Satın alma, arıza, etkinlik ya da gezi isteğinizi yazın; seçtiğiniz yöneticiye iletilir."
          action={
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={onYeni}>
              Yeni talep
            </button>
          }
        />
      </div>
    );
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {sayfa.visible.map((t) => (
          <TalepSatiri key={t.id} t={t} />
        ))}
      </ul>
      <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
    </div>
  );
};

export default Taleplerim;
