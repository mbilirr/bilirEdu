// ============================================================================
// Aşama 753: SALONLAR — kapasite, düzey, gözetmen ve otomatik yerleşim (taslak v1, ekran 3).
//  Otomatik yerleşim: düzeye ayrılmış salonlar önce, aynı okuldan adaylar art arda oturmaz; sınava girmiş aday
//  yerinden oynatılmaz. Salon listesi ve imza listesi PDF'i 754'te (giriş belgesiyle birlikte).
// ============================================================================
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { DoorOpen, Info, Pencil, Plus, Shuffle, Trash2 } from 'lucide-react';
import { EmptyState, cx } from '../../ui/kit';
import { MoreMenu } from '../../ui/MoreMenu';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { appConfirm, appSecim } from '../../../lib/appDialog';
import { basariBildir, bilgiBildir, hataBildir } from '../../../lib/bildirim';
import { lazyNamed } from '../../../lib/lazyLoad';
import type { BursSalon, BursSinav } from '../../../lib/bursluluk/tipler';
import { bursSalonSil, bursSalonlar, bursYerlestir } from '../../../services/burslulukService';
import { BosSinav } from './Adaylar';

const SalonPenceresi = lazyNamed(() => import('./SalonPenceresi'), 'SalonPenceresi');

export const Salonlar: React.FC<{ sinav: BursSinav | null; yenile: () => Promise<void> | void; onSinavlar: () => void }> = ({ sinav, yenile, onSinavlar }) => {
  const [liste, setListe] = useState<BursSalon[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [pencere, setPencere] = useState<{ salon: BursSalon | null } | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const sinavId = sinav?.id;

  const oku = useCallback(() => {
    if (!sinavId) return;
    return bursSalonlar(sinavId)
      .then((l) => {
        setListe(l);
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Salonlar okunamadı.'));
  }, [sinavId]);
  useEffect(() => {
    setListe(null);
    void oku();
  }, [oku]);

  const bitti = async () => {
    setPencere(null);
    await Promise.all([oku(), yenile()]);
  };
  const yerlestir = async () => {
    const sec = await appSecim({
      title: 'Otomatik yerleştir',
      message: 'Sınava girmemiş adayların salon ve sırası yeniden verilir. Aynı okuldan adaylar art arda oturmaz.',
      secenekler: [
        { ad: 'Okul içinde ada göre', ek: 'Aynı okulun adayları alfabetik sırayla dağıtılır' },
        { ad: 'Okul içinde karışık', ek: 'Aynı okulun adayları karışık sırayla dağıtılır' },
      ],
      okText: 'Yerleştir',
    });
    if (sec === null || !sinavId) return;
    setMesgul(true);
    try {
      const r = await bursYerlestir(sinavId, sec === 1);
      if (r.yer_yok) bilgiBildir(`${r.yerlesen} aday yerleşti`, `${r.yer_yok} adaya yer kalmadı. Salon ekleyin ya da kapasiteyi artırın.`);
      else basariBildir(`${r.yerlesen} aday yerleşti`);
      await Promise.all([oku(), yenile()]);
    } catch (e) {
      hataBildir('Yerleşim yapılamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(false);
    }
  };
  const sil = async (l: BursSalon) => {
    const evet = await appConfirm({
      title: 'Salon silinsin mi?',
      message: l.dolu ? `${l.ad} silinir; içindeki ${l.dolu} aday salonsuz kalır.` : `${l.ad} silinir.`,
      confirmText: 'Sil',
      danger: true,
    });
    if (!evet) return;
    try {
      await bursSalonSil(l.id);
      basariBildir('Salon silindi');
      await bitti();
    } catch (e) {
      hataBildir('Silinemedi', e instanceof Error ? e.message : undefined);
    }
  };

  if (!sinav) return <BosSinav onSinavlar={onSinavlar} />;
  const kapali = sinav.durum === 'kapandi';
  const kapasite = (liste || []).reduce((t, l) => t + l.kapasite, 0);
  const dugmeler = !kapali && (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" onClick={() => setPencere({ salon: null })}>
        <Plus className="w-3.5 h-3.5" aria-hidden /> Salon ekle
      </button>
      <button
        type="button"
        className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32 text-xs"
        onClick={() => void yerlestir()}
        disabled={mesgul || !liste?.length || !sinav.sayi.aday}
        aria-busy={mesgul}
      >
        <Shuffle className="w-3.5 h-3.5" aria-hidden /> {mesgul ? 'Yerleşiyor…' : 'Otomatik yerleştir'}
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          {sinav.ad} · {liste?.length ?? 0} salon · {kapasite} kişilik · {sinav.sayi.yerlesen} / {sinav.sayi.aday} aday yerleşti
        </p>
        {dugmeler}
      </div>
      {sinav.sayi.aday > kapasite && liste && liste.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-fg">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
          Toplam kapasite ({kapasite}) aday sayısından ({sinav.sayi.aday}) az. {sinav.sayi.aday - kapasite} adaya yer kalmaz.
        </p>
      )}
      {hata && !liste ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !liste ? (
        <Yukleniyor metin="Salonlar yükleniyor…" />
      ) : !liste.length ? (
        <div className="ui-card">
          <EmptyState icon={DoorOpen} title="Henüz salon yok" description="Salonları kapasiteleriyle ekleyin; isterseniz salonu bir sınıf düzeyine ayırın." action={dugmeler || undefined} />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {liste.map((l) => {
            const oran = Math.min(100, Math.round((l.dolu / l.kapasite) * 100));
            return (
              <div key={l.id} className="ui-card ui-card-pad space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-fg truncate">{l.ad}</strong>
                  <div className="flex items-center gap-1">
                    <span className={cx('ui-chip tabular-nums', l.dolu >= l.kapasite ? 'ui-chip-success' : 'ui-chip-neutral')}>
                      {l.dolu} / {l.kapasite}
                    </span>
                    {!kapali && (
                      <MoreMenu
                        ariaLabel={`${l.ad}: işlemler`}
                        sheetTitle={l.ad}
                        items={[
                          { label: 'Düzenle', icon: Pencil, onClick: () => setPencere({ salon: l }) },
                          { label: 'Sil', icon: Trash2, danger: true, onClick: () => void sil(l) },
                        ]}
                      />
                    )}
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden" role="presentation">
                  <div className="h-full w-full origin-left rounded-full bg-brand transition-transform" style={{ transform: `scaleX(${oran / 100})` }} />
                </div>
                <p className="text-xs text-muted">
                  {l.duzey ? `${l.duzey}. sınıf` : 'Karışık düzey'}
                  {l.gozetmen ? ` · Gözetmen: ${l.gozetmen}` : ''}
                </p>
              </div>
            );
          })}
        </div>
      )}
      {pencere && (
        <Suspense fallback={null}>
          <SalonPenceresi sinav={sinav} salon={pencere.salon} onClose={() => setPencere(null)} onBitti={bitti} />
        </Suspense>
      )}
    </div>
  );
};
