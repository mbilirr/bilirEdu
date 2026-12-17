// ============================================================================
// Aşama 456: TALEPLER — sayfa kabuğu (kurum bölümü "talep", varsayılan kapalı; yalnız çoklu kurum).
//  Alt sayfalar sol menüden seçilir (Aşama 448): Taleplerim (her öğretmen) · Gelen talepler (idare).
//  Her alt sayfa ayrı parça olarak yalnız açılınca iner. Kim neyi görür veritabanında hesaplanır (sql/456).
// ============================================================================
import React, { Suspense, useEffect, useState } from 'react';
import { BarChart3, ClipboardList, Plus, Settings2 } from 'lucide-react';
import { PageHeader } from '../../ui/kit';
import { altSayfaAdi } from '../../Layout/altSayfalar'; // Aşama 571: alt sayfa adları tek kaynak
import { Yukleniyor } from '../../ui/Durum';
import { lazyNamed, prefetchModules } from '../../../lib/lazyLoad';
import { useHistoryState } from '../../../lib/useHistoryState';
import { dataService } from '../../../services/dataService';
import { useTalepOzet } from './useTalepOzet';

const Taleplerim = lazyNamed(() => import('./Taleplerim'), 'Taleplerim');
const GelenTalepler = lazyNamed(() => import('./GelenTalepler'), 'GelenTalepler');
const TalepFormu = lazyNamed(() => import('./TalepFormu'), 'TalepFormu');
const BirimAyari = lazyNamed(() => import('./BirimAyari'), 'BirimAyari');
const RaporPenceresi = lazyNamed(() => import('./RaporPenceresi'), 'RaporPenceresi'); // Aşama 489

type Sekme = 'taleplerim' | 'gelen';

export const TalepSayfasi: React.FC = () => {
  const idare = dataService.talepIdare();
  const [sekme] = useHistoryState<Sekme | null>('talep.sekme', null); // sol menüden seçilir
  const gorunen: Sekme = sekme === 'gelen' && idare ? 'gelen' : 'taleplerim';
  const { surum, ozet } = useTalepOzet(true);
  const [form, setForm] = useState(false);
  const [birim, setBirim] = useState(false);
  const [rapor, setRapor] = useState(false); // Aşama 489
  // Aşama 456: form ve ayar penceresi sayfa açıldıktan sonra boşta önceden iner (ilk tıklamada gecikme olmasın)
  useEffect(() => prefetchModules([() => import('./TalepFormu'), ...(idare ? [() => import('./BirimAyari')] : [])], 1200), [idare]);
  const [yenile, setYenile] = useState(0); // kayıt sonrası listeleri hemen yeniler (canlı sinyal gecikse de)

  return (
    <div className="space-y-4" id="talepler">
      <PageHeader
        icon={ClipboardList}
        tone="warning"
        ust={idare ? 'Talepler' : undefined}
        title={(idare && altSayfaAdi('talepler', gorunen)) || 'Talepler'}
        description={
          gorunen === 'gelen'
            ? 'Öğretmenlerin talepleri: onaylayın, satın alma birimine iletin, tamamlandı deyin'
            : 'Satın alma, arıza, etkinlik ve gezi isteklerinizi idareye iletin'
        }
        actions={
          gorunen === 'gelen' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" onClick={() => setRapor(true)}>
                <BarChart3 className="w-3.5 h-3.5" aria-hidden /> Rapor
              </button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" onClick={() => setBirim(true)}>
                <Settings2 className="w-3.5 h-3.5" aria-hidden /> Ayarlar
              </button>
            </div>
          ) : (
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => setForm(true)}>
              <Plus className="w-3.5 h-3.5" aria-hidden /> Yeni talep
            </button>
          )
        }
      />
      <Suspense fallback={<Yukleniyor metin="Yükleniyor…" />}>
        {gorunen === 'gelen' ? <GelenTalepler surum={surum + yenile} toplam={ozet?.gelen?.toplam} ayarSurum={yenile} /> : <Taleplerim surum={surum + yenile} onYeni={() => setForm(true)} />}
      </Suspense>
      {form && (
        <Suspense fallback={null}>
          <TalepFormu
            onClose={() => setForm(false)}
            onGonderildi={() => {
              setForm(false);
              setYenile((n) => n + 1);
            }}
          />
        </Suspense>
      )}
      {rapor && (
        <Suspense fallback={null}>
          <RaporPenceresi onClose={() => setRapor(false)} />
        </Suspense>
      )}
      {birim && (
        <Suspense fallback={null}>
          <BirimAyari onClose={() => setBirim(false)} onKaydedildi={() => setYenile((n) => n + 1)} />
        </Suspense>
      )}
    </div>
  );
};

export default TalepSayfasi;
