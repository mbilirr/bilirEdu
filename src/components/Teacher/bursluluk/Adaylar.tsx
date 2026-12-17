// ============================================================================
// Aşama 753: ADAYLAR — kurum öğrencileri + dış adaylar (taslak v1, ekran 2).
//  Kurum öğrencisi seçiciden eklenir (bilgileri öğrenci kaydından gelir); dış aday elle ya da Excel'den.
//  Telefonda okul ve salon sütunu gizlenir; satır işlemleri "⋯" menüsündedir. Liste 50'şer gösterilir.
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, GraduationCap, Pencil, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react';
import { EmptyState, Segmented, cx } from '../../ui/kit';
import { MoreMenu } from '../../ui/MoreMenu';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { inputCls } from '../FormParts';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { lazyNamed } from '../../../lib/lazyLoad';
import { trFold } from '../../../lib/importNormalize';
import type { BursAday, BursSinav } from '../../../lib/bursluluk/tipler';
import { bursAdaySil, bursAdaylar } from '../../../services/burslulukService';
import { belgeleriIndir } from './belgeIndir';

const AdayPenceresi = lazyNamed(() => import('./AdayPenceresi'), 'AdayPenceresi');
const OgrenciSecPenceresi = lazyNamed(() => import('./OgrenciSecPenceresi'), 'OgrenciSecPenceresi');
const AdayExcelPenceresi = lazyNamed(() => import('./AdayExcelPenceresi'), 'AdayExcelPenceresi');

const Rozet: React.FC<{ n: number }> = ({ n }) => <span className="ml-1 text-muted tabular-nums">{n}</span>;

type Suzgec = 'tumu' | 'kurum' | 'dis' | 'salonsuz' | 'kvkksiz';

export const adayDurumu = (a: BursAday): { ad: string; ton: string } => {
  if (!a.student_id && !a.kvkk_at) return { ad: 'Aydınlatma onayı yok', ton: 'ui-chip-warning' };
  if (!a.salon_id) return { ad: 'Salonsuz', ton: 'ui-chip-warning' };
  if (a.geldi_at) return { ad: 'Sınava girdi', ton: 'ui-chip-info' };
  return { ad: 'Yerleşti', ton: 'ui-chip-success' };
};

export const BosSinav: React.FC<{ onSinavlar: () => void }> = ({ onSinavlar }) => (
  <div className="ui-card">
    <EmptyState
      icon={GraduationCap}
      title="Önce bir kurum sınavı tanımlayın"
      description="Adaylar ve salonlar kurumun kendi bursluluk sınavına bağlıdır."
      action={
        <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={onSinavlar}>
          Sınavlar
        </button>
      }
    />
  </div>
);

export const Adaylar: React.FC<{ sinav: BursSinav | null; yenile: () => Promise<void> | void; onSinavlar: () => void }> = ({ sinav, yenile, onSinavlar }) => {
  const [liste, setListe] = useState<BursAday[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [ara, setAra] = useState('');
  const [suzgec, setSuzgec] = useState<Suzgec>('tumu');
  const [pencere, setPencere] = useState<'ogrenci' | 'excel' | { aday: BursAday | null } | null>(null);
  const sinavId = sinav?.id;

  const oku = useCallback(() => {
    if (!sinavId) return;
    return bursAdaylar(sinavId)
      .then((l) => {
        setListe(l);
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Adaylar okunamadı.'));
  }, [sinavId]);
  useEffect(() => {
    setListe(null);
    void oku();
  }, [oku]);

  const sayilar = useMemo(() => {
    const l = liste || [];
    return {
      tumu: l.length,
      kurum: l.filter((a) => a.student_id).length,
      dis: l.filter((a) => !a.student_id).length,
      salonsuz: l.filter((a) => !a.salon_id).length,
      kvkksiz: l.filter((a) => !a.student_id && !a.kvkk_at).length,
    };
  }, [liste]);
  const gorunen = useMemo(() => {
    const q = trFold(ara.trim());
    return (liste || []).filter((a) => {
      if (suzgec === 'kurum' && !a.student_id) return false;
      if (suzgec === 'dis' && a.student_id) return false;
      if (suzgec === 'salonsuz' && a.salon_id) return false;
      if (suzgec === 'kvkksiz' && (a.student_id || a.kvkk_at)) return false;
      return !q || trFold(a.ad_soyad).includes(q) || a.aday_no.includes(q) || trFold(a.okul).includes(q);
    });
  }, [liste, ara, suzgec]);
  const sayfa = usePagedList(gorunen, `${sinavId}|${ara}|${suzgec}`);

  const bitti = async () => {
    setPencere(null);
    await Promise.all([oku(), yenile()]);
  };
  const sil = async (a: BursAday) => {
    const evet = await appConfirm({ title: 'Aday silinsin mi?', message: `${a.aday_no} · ${a.ad_soyad} sınav listesinden çıkarılır.`, confirmText: 'Sil', danger: true });
    if (!evet) return;
    try {
      await bursAdaySil([a.id]);
      basariBildir('Aday silindi');
      await bitti();
    } catch (e) {
      hataBildir('Silinemedi', e instanceof Error ? e.message : undefined);
    }
  };

  // Aşama 754: tek adayın giriş belgesi (A5)
  const belge = async (a: BursAday) => {
    if (!sinav) return;
    try {
      await belgeleriIndir(sinav, [a], []);
    } catch (e) {
      hataBildir('PDF hazırlanamadı', e instanceof Error ? e.message : undefined);
    }
  };

  if (!sinav) return <BosSinav onSinavlar={onSinavlar} />;
  const kapali = sinav.durum === 'kapandi';
  const dugmeler = !kapali && (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere('ogrenci')}>
        <Users className="w-3.5 h-3.5" aria-hidden /> Öğrenci seç
      </button>
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere('excel')}>
        <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden /> Excel yükle
      </button>
      <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere({ aday: null })}>
        <Plus className="w-3.5 h-3.5" aria-hidden /> Aday ekle
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          {sinav.ad} · {sayilar.tumu} aday · {sayilar.dis} dış aday{kapali ? ' · sınav kapandı' : ''}
        </p>
        {dugmeler}
      </div>
      {hata && !liste ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !liste ? (
        <Yukleniyor metin="Adaylar yükleniyor…" />
      ) : !liste.length ? (
        <div className="ui-card">
          <EmptyState icon={UserPlus} title="Henüz aday yok" description="Kurum öğrencilerinizi seçin, dış adayları tek tek ekleyin ya da Excel'den yükleyin." action={dugmeler || undefined} />
        </div>
      ) : (
        <div className="ui-card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 p-3 border-b border-line">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
              <input className={cx(inputCls, 'pl-8')} value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Ad, okul ya da aday no ara" aria-label="Aday ara" />
            </div>
            <Segmented<Suzgec>
              size="sm"
              value={suzgec}
              onChange={setSuzgec}
              items={[
                { value: 'tumu', label: 'Tümü', badge: <Rozet n={sayilar.tumu} /> },
                { value: 'kurum', label: 'Kurum', badge: <Rozet n={sayilar.kurum} /> },
                { value: 'dis', label: 'Dış aday', badge: <Rozet n={sayilar.dis} /> },
                { value: 'salonsuz', label: 'Salonsuz', badge: <Rozet n={sayilar.salonsuz} /> },
                ...(sayilar.kvkksiz ? [{ value: 'kvkksiz' as const, label: 'Onaysız', badge: <Rozet n={sayilar.kvkksiz} /> }] : []),
              ]}
            />
          </div>
          {!gorunen.length ? (
            <p className="px-4 py-8 text-center text-xs text-muted">Aramaya uyan aday yok.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-fg-2">
                <thead className="bg-surface-2 text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                      Aday no
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Ad soyad
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium hidden md:table-cell">
                      Okul
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Sınıf
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium hidden sm:table-cell whitespace-nowrap">
                      Salon · sıra
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium hidden sm:table-cell">
                      Durum
                    </th>
                    <th scope="col" className="px-2 py-2 w-10">
                      <span className="sr-only">İşlemler</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sayfa.visible.map((a) => {
                    const d = adayDurumu(a);
                    return (
                      <tr key={a.id}>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">{a.aday_no}</td>
                        <td className="px-3 py-2 text-fg">
                          <span className="font-medium">{a.ad_soyad}</span>
                          {a.student_id && <span className="ui-chip ui-chip-info ml-1.5">Kurum</span>}
                          <span className={cx('ui-chip ml-1.5 sm:hidden', d.ton)}>{d.ad}</span>
                        </td>
                        <td className="px-3 py-2 hidden md:table-cell text-muted">{a.okul || '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{a.sinif || `${a.duzey}. sınıf`}</td>
                        <td className="px-3 py-2 hidden sm:table-cell tabular-nums whitespace-nowrap">{a.salon ? `${a.salon} · ${String(a.sira ?? '').padStart(2, '0')}` : '—'}</td>
                        <td className="px-3 py-2 hidden sm:table-cell">
                          <span className={cx('ui-chip', d.ton)}>{d.ad}</span>
                        </td>
                        <td className="px-2 py-1">
                          {!a.anonim_at && (
                            <MoreMenu
                              ariaLabel={`${a.ad_soyad}: işlemler`}
                              sheetTitle={a.ad_soyad}
                              items={[
                                { label: 'Giriş belgesi', icon: FileText, onClick: () => void belge(a) },
                                { label: 'Düzenle', icon: Pencil, onClick: () => setPencere({ aday: a }), show: !kapali && !a.student_id },
                                { label: 'Sil', icon: Trash2, danger: true, onClick: () => void sil(a), show: !kapali && a.puan === null && a.karar_oran === null },
                              ]}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
        </div>
      )}
      <Suspense fallback={null}>
        {pencere === 'ogrenci' && <OgrenciSecPenceresi sinav={sinav} onClose={() => setPencere(null)} onBitti={bitti} />}
        {pencere === 'excel' && <AdayExcelPenceresi sinav={sinav} onClose={() => setPencere(null)} onBitti={bitti} />}
        {pencere && typeof pencere === 'object' && <AdayPenceresi sinav={sinav} aday={pencere.aday} onClose={() => setPencere(null)} onBitti={bitti} />}
      </Suspense>
    </div>
  );
};
