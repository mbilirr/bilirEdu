// ============================================================================
// Aşama 754: BELGELER — giriş belgeleri (toplu / salona göre / düzeye göre), kapı ve imza listeleri,
//  kurum içi sınav belgesi (taslak v1, ekran 4). PDF tarayıcıda üretilir; veli iletişimi belgeye yazılmaz.
// ============================================================================
import React, { Suspense, useMemo, useState } from 'react';
import { AlertTriangle, ClipboardList, Download, FileText, School } from 'lucide-react';
import { EmptyState, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox } from '../FormParts';
import { hataBildir } from '../../../lib/bildirim';
import { lazyNamed } from '../../../lib/lazyLoad';
import type { BursSinav } from '../../../lib/bursluluk/tipler';
import { BosSinav } from './Adaylar';
import { belgeleriIndir, salonListesiIndir } from './belgeIndir';
import { useSinavVerisi } from './useSinavVerisi';

const KurumIciBelgePenceresi = lazyNamed(() => import('./KurumIciBelgePenceresi'), 'KurumIciBelgePenceresi');

export const Belgeler: React.FC<{ sinav: BursSinav | null; onSinavlar: () => void }> = ({ sinav, onSinavlar }) => {
  const { veri, hata, oku } = useSinavVerisi(sinav?.id);
  const [duzey, setDuzey] = useState<number | null>(null);
  const [mesgul, setMesgul] = useState<string | null>(null);
  const [kurumIci, setKurumIci] = useState(false);

  const secili = useMemo(() => (veri?.adaylar || []).filter((a) => !a.anonim_at && (duzey === null || a.duzey === duzey)), [veri, duzey]);
  const salonsuz = secili.filter((a) => !a.salon_id).length;

  const calistir = async (anahtar: string, is: () => Promise<void>) => {
    setMesgul(anahtar);
    try {
      await is();
    } catch (e) {
      hataBildir('PDF hazırlanamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(null);
    }
  };
  const kurumIciKarti = (
    <div className="ui-card ui-card-pad flex flex-wrap items-center gap-3">
      <School className="w-5 h-5 text-muted shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">Kurum içi sınav belgesi</p>
        <p className="text-xs text-muted">Kendi öğrencilerinize deneme ya da yazılı uygularken isteğe bağlı giriş belgesi (sınıf ve öğrenci no ile).</p>
      </div>
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" onClick={() => setKurumIci(true)}>
        <FileText className="w-3.5 h-3.5" aria-hidden /> Belge hazırla
      </button>
    </div>
  );
  const pencere = kurumIci && (
    <Suspense fallback={null}>
      <KurumIciBelgePenceresi onClose={() => setKurumIci(false)} />
    </Suspense>
  );

  if (!sinav)
    return (
      <div className="space-y-4">
        <BosSinav onSinavlar={onSinavlar} />
        {kurumIciKarti}
        {pencere}
      </div>
    );
  if (hata && !veri) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!veri) return <Yukleniyor metin="Adaylar yükleniyor…" />;
  const { salonlar } = veri;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          {sinav.ad} · {secili.length} aday · {secili.length - salonsuz} yerleşti
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {sinav.duzeyler.length > 1 && (
            <div className="w-36">
              <SelectBox aria-label="Sınıf düzeyi" value={duzey ?? ''} onChange={(e) => setDuzey(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Tüm düzeyler</option>
                {sinav.duzeyler.map((d) => (
                  <option key={d} value={d}>
                    {d}. sınıf
                  </option>
                ))}
              </SelectBox>
            </div>
          )}
          <button
            type="button"
            className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32 text-xs"
            disabled={!secili.length || !!mesgul}
            aria-busy={mesgul === 'hepsi'}
            onClick={() => void calistir('hepsi', () => belgeleriIndir(sinav, secili, salonlar, duzey ? `${duzey}_sinif` : ''))}
          >
            <Download className="w-3.5 h-3.5" aria-hidden /> {mesgul === 'hepsi' ? 'Hazırlanıyor…' : 'Belgeleri indir'}
          </button>
        </div>
      </div>
      {salonsuz > 0 && (
        <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-fg">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
          {salonsuz} adayın salonu yok; belgelerinde salon ve sıra boş çıkar. Salonlar sayfasında yerleşimi tamamlayın.
        </p>
      )}
      {!secili.length ? (
        <div className="ui-card">
          <EmptyState icon={ClipboardList} title="Belge çıkacak aday yok" description="Önce Adaylar sayfasından aday ekleyin." />
        </div>
      ) : !salonlar.length ? (
        <div className="ui-card">
          <EmptyState icon={ClipboardList} title="Salon tanımlanmadı" description="Kapı ve imza listeleri salona göre çıkar. Salonlar sayfasından salon ekleyin." />
        </div>
      ) : (
        <div className="ui-card overflow-hidden">
          <ul className="divide-y divide-line">
            {salonlar.map((l) => {
              const icinde = secili.filter((a) => a.salon_id === l.id);
              return (
                <li key={l.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-fg truncate">{l.ad}</p>
                    <p className="text-xs text-muted">
                      {icinde.length} aday{l.duzey ? ` · ${l.duzey}. sınıf` : ''}
                      {l.gozetmen ? ` · ${l.gozetmen}` : ''}
                    </p>
                  </div>
                  <div className={cx('flex flex-wrap items-center gap-2', !icinde.length && 'opacity-60')}>
                    {(
                      [
                        ['b', 'Belgeler', () => belgeleriIndir(sinav, icinde, [l], l.ad)],
                        ['k', 'Kapı listesi', () => salonListesiIndir('kapi', sinav, icinde, [l])],
                        ['i', 'İmza listesi', () => salonListesiIndir('imza', sinav, icinde, [l])],
                      ] as const
                    ).map(([k, ad, is]) => (
                      <button
                        key={k}
                        type="button"
                        className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs"
                        disabled={!icinde.length || !!mesgul}
                        aria-busy={mesgul === `${l.id}${k}`}
                        onClick={() => void calistir(`${l.id}${k}`, is)}
                      >
                        {mesgul === `${l.id}${k}` ? 'Hazırlanıyor…' : ad}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/50 px-4 py-2.5">
            <span className="mr-auto text-xs text-muted">Bütün salonlar tek dosyada (her salon yeni sayfada)</span>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-28 text-xs" disabled={!!mesgul} onClick={() => void calistir('tk', () => salonListesiIndir('kapi', sinav, secili, salonlar))}>
              Kapı listeleri
            </button>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-28 text-xs" disabled={!!mesgul} onClick={() => void calistir('ti', () => salonListesiIndir('imza', sinav, secili, salonlar))}>
              İmza listeleri
            </button>
          </div>
        </div>
      )}
      {kurumIciKarti}
      {pencere}
    </div>
  );
};
