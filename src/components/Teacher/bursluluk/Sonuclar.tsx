// ============================================================================
// Aşama 758: SONUÇLAR — puan yükle (Excel / optik TXT / elle) → Sırala (düzey başına) → karar → veliye gönder.
//  Eşitlik: sınavda "açık uçlu puanı" seçiliyse o bozar; bozulamayan eşitlik aynı sırada "eşit" görünür, karar idarenin.
//  Öneri sınavın burs dilimlerinden gelir; veliye giden sonuç yalnız idarenin KARARIDIR. Liste 50'şer gösterilir.
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCheck, ClipboardList, ListOrdered, Pencil, Search, Send, Undo2, Upload, Award } from 'lucide-react';
import { EmptyState, cx } from '../../ui/kit';
import { MoreMenu } from '../../ui/MoreMenu';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox, inputCls } from '../FormParts';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, bilgiBildir, hataBildir } from '../../../lib/bildirim';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { lazyNamed } from '../../../lib/lazyLoad';
import { trFold } from '../../../lib/importNormalize';
import { oranYaz } from '../../../lib/bursluluk/puan';
import type { BursSinav, BursSonucSatiri } from '../../../lib/bursluluk/tipler';
import { bursKarar, bursSirala, bursSonucGeriCek, bursSonuclar } from '../../../services/burslulukService';
import { BosSinav } from './Adaylar';

const PuanPenceresi = lazyNamed(() => import('./PuanPenceresi'), 'PuanPenceresi');
const KararPenceresi = lazyNamed(() => import('./SonucPencereleri'), 'KararPenceresi');
const ElPuanPenceresi = lazyNamed(() => import('./SonucPencereleri'), 'ElPuanPenceresi');
const SonucGonderPenceresi = lazyNamed(() => import('./SonucGonderPenceresi'), 'SonucGonderPenceresi');

type Pencere = 'puan' | 'gonder' | { karar: BursSonucSatiri } | { elle: BursSonucSatiri } | null;

export const sonucDurumu = (a: BursSonucSatiri): { ad: string; ton: string } => {
  if (a.anonim) return { ad: 'Anonim', ton: 'ui-chip-neutral' };
  if (a.sonuc_at) return { ad: 'Gönderildi', ton: 'ui-chip-success' };
  if (a.karar_oran !== null) return { ad: 'Karar verildi', ton: 'ui-chip-info' };
  if (a.sira_no !== null) return { ad: 'Karar bekliyor', ton: 'ui-chip-warning' };
  if (a.puan !== null) return { ad: 'Sıralanmadı', ton: 'ui-chip-warning' };
  return { ad: a.geldi ? 'Puan yok' : 'Girmedi', ton: 'ui-chip-neutral' };
};

export const Sonuclar: React.FC<{ sinav: BursSinav | null; yenile: () => Promise<void> | void; onSinavlar: () => void }> = ({ sinav, yenile, onSinavlar }) => {
  const [liste, setListe] = useState<BursSonucSatiri[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [ara, setAra] = useState('');
  const [duzey, setDuzey] = useState(0);
  const [pencere, setPencere] = useState<Pencere>(null);
  const [mesgul, setMesgul] = useState(false);
  const sinavId = sinav?.id;

  const oku = useCallback(() => {
    if (!sinavId) return;
    return bursSonuclar(sinavId)
      .then((l) => {
        setListe(l);
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Sonuçlar okunamadı.'));
  }, [sinavId]);
  useEffect(() => {
    setListe(null);
    setDuzey(0);
    void oku();
  }, [oku]);

  const duzeyde = useMemo(() => (liste || []).filter((a) => !duzey || a.duzey === duzey), [liste, duzey]);
  const sayi = useMemo(() => {
    const l = duzeyde;
    return {
      puanli: l.filter((a) => a.puan !== null).length,
      sirasiz: l.filter((a) => a.puan !== null && a.sira_no === null && !a.anonim).length,
      kararsiz: l.filter((a) => a.sira_no !== null && a.karar_oran === null && !a.anonim && !a.sonuc_at),
      esit: l.filter((a) => a.esit).length,
      giden: l.filter((a) => a.sonuc_at).length,
      gonderilecek: l.filter((a) => a.karar_oran !== null && a.sira_no !== null && !a.sonuc_at && !a.anonim).length,
    };
  }, [duzeyde]);
  const gorunen = useMemo(() => {
    const q = trFold(ara.trim());
    return duzeyde.filter((a) => !q || trFold(a.ad_soyad).includes(q) || a.aday_no.includes(q) || trFold(a.okul).includes(q));
  }, [duzeyde, ara]);
  const sayfa = usePagedList(gorunen, `${sinavId}|${ara}|${duzey}`);

  const bitti = async () => {
    setPencere(null);
    await Promise.all([oku(), yenile()]);
  };
  const isle = async (f: () => Promise<void>) => {
    setMesgul(true);
    try {
      await f();
      await bitti();
    } catch (e) {
      hataBildir('İşlem yapılamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(false);
    }
  };
  const sirala = () =>
    isle(async () => {
      const r = await bursSirala(sinav!.id);
      if (r.esit) bilgiBildir(`${r.siralanan} aday sıralandı`, `${r.esit} aday aynı sırada (eşit); kararı idare verir.`);
      else basariBildir(`${r.siralanan} aday sıralandı`);
    });
  const oneriOnayla = async () => {
    const l = sayi.kararsiz;
    const evet = await appConfirm({ title: 'Öneriler karar olarak kaydedilsin mi?', message: `${l.length} adayın kararı, burs dilimlerinden gelen öneri olur. Dilim dışındakiler "burs yok" olur. Kararları sonra tek tek değiştirebilirsiniz.`, confirmText: 'Onayla' });
    if (!evet) return;
    await isle(async () => {
      const r = await bursKarar(
        l.map((a) => a.id),
        null,
        true,
      );
      basariBildir(`${r.degisen} adayın kararı kaydedildi`);
    });
  };
  const geriCek = async (a: BursSonucSatiri) => {
    const evet = await appConfirm({ title: 'Sonuç geri çekilsin mi?', message: `${a.aday_no} · ${a.ad_soyad}: veliye giden bağlantı kapanır; puan ve karar yeniden değiştirilebilir.`, confirmText: 'Geri çek', danger: true });
    if (!evet) return;
    await isle(async () => {
      await bursSonucGeriCek([a.id]);
      basariBildir('Sonuç geri çekildi');
    });
  };

  if (!sinav) return <BosSinav onSinavlar={onSinavlar} />;
  const kapali = sinav.durum === 'kapandi';
  const dugmeler = !kapali && (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere('puan')} disabled={mesgul}>
        <Upload className="w-3.5 h-3.5" aria-hidden /> Puan yükle
      </button>
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => void sirala()} disabled={mesgul || !(liste || []).some((a) => a.puan !== null)} aria-busy={mesgul}>
        <ListOrdered className="w-3.5 h-3.5" aria-hidden /> Sırala
      </button>
      <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere('gonder')} disabled={mesgul || !(liste || []).some((a) => a.karar_oran !== null && a.sira_no !== null)}>
        <Send className="w-3.5 h-3.5" aria-hidden /> Veliye gönder
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          {sinav.ad} · {liste?.length ?? 0} aday · {sayi.puanli} puanlı · {sayi.giden} sonuç gönderildi{kapali ? ' · sınav kapandı' : ''}
        </p>
        {dugmeler}
      </div>
      {hata && !liste ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !liste ? (
        <Yukleniyor metin="Sonuçlar yükleniyor…" />
      ) : !liste.length ? (
        <div className="ui-card">
          <EmptyState icon={ClipboardList} title="Bu sınavda aday yok" description="Önce Adaylar sayfasından aday ekleyin; sınavdan sonra puanları buraya yükleyin." />
        </div>
      ) : (
        <>
          {!kapali && (sayi.sirasiz > 0 || sayi.kararsiz.length > 0) && (
            <div className="ui-card flex flex-wrap items-center gap-3 p-3">
              <Award className="w-4 h-4 text-warning-fg shrink-0" aria-hidden />
              <p className="flex-1 min-w-0 text-xs text-fg-2">
                {sayi.sirasiz > 0
                  ? `${sayi.sirasiz} adayın puanı değişti ya da yeni girildi; sıralamayı yenilemek için "Sırala"ya basın.`
                  : `${sayi.kararsiz.length} adayın burs kararı verilmedi.${sayi.esit ? ` ${sayi.esit} aday eşit sırada; onların kararını tek tek verin.` : ''}`}
              </p>
              {sayi.sirasiz > 0 ? (
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => void sirala()} disabled={mesgul}>
                  <ListOrdered className="w-3.5 h-3.5" aria-hidden /> Sırala
                </button>
              ) : (
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 text-xs" onClick={() => void oneriOnayla()} disabled={mesgul}>
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden /> Öneriyi onayla
                </button>
              )}
            </div>
          )}
          <div className="ui-card overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 p-3 border-b border-line">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
                <input className={cx(inputCls, 'pl-8')} value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Ad, okul ya da aday no ara" aria-label="Aday ara" />
              </div>
              {sinav.duzeyler.length > 1 && (
                <div className="w-full sm:w-40">
                  <SelectBox aria-label="Sınıf düzeyi" value={duzey || ''} onChange={(e) => setDuzey(Number(e.target.value) || 0)}>
                    <option value="">Tüm düzeyler ({liste.length})</option>
                    {sinav.duzeyler.map((d) => (
                      <option key={d} value={d}>
                        {d}. sınıf ({liste.filter((a) => a.duzey === d).length})
                      </option>
                    ))}
                  </SelectBox>
                </div>
              )}
            </div>
            {!gorunen.length ? (
              <p className="px-4 py-8 text-center text-xs text-muted">Aramaya uyan aday yok.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-fg-2">
                  <thead className="bg-surface-2 text-muted">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium w-12">
                        Sıra
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Aday
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium hidden md:table-cell whitespace-nowrap">
                        D · Y · B
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium hidden md:table-cell">
                        Açık
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium text-right">
                        Puan
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium hidden sm:table-cell">
                        Öneri
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Karar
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
                      const d = sonucDurumu(a);
                      const degisir = !kapali && !a.anonim && !a.sonuc_at;
                      return (
                        <tr key={a.id}>
                          <td className="px-3 py-2 tabular-nums whitespace-nowrap font-semibold text-fg">
                            {a.sira_no ?? '—'}
                            {a.esit && <span className="ui-chip ui-chip-warning ml-1">eşit</span>}
                          </td>
                          <td className="px-3 py-2 text-fg min-w-[10rem]">
                            <span className="font-medium">{a.ad_soyad}</span>
                            <span className="block text-muted tabular-nums">
                              {a.aday_no} · {a.duzey}. sınıf{a.student_id ? ' · Kurum' : ''}
                            </span>
                          </td>
                          <td className="px-3 py-2 hidden md:table-cell tabular-nums whitespace-nowrap">{a.d === null ? '—' : `${a.d} · ${a.y ?? 0} · ${a.b ?? 0}`}</td>
                          <td className="px-3 py-2 hidden md:table-cell tabular-nums">{a.acik ?? '—'}</td>
                          <td className="px-3 py-2 tabular-nums text-right font-semibold text-fg">{a.puan ?? '—'}</td>
                          <td className="px-3 py-2 hidden sm:table-cell whitespace-nowrap">{a.sira_no === null ? '—' : oranYaz(a.oneri_oran)}</td>
                          <td className="px-3 py-2 whitespace-nowrap font-medium text-fg">{oranYaz(a.karar_oran)}</td>
                          <td className="px-3 py-2 hidden sm:table-cell">
                            <span className={cx('ui-chip', d.ton)}>{d.ad}</span>
                          </td>
                          <td className="px-2 py-1">
                            {!kapali && !a.anonim && (
                              <MoreMenu
                                ariaLabel={`${a.ad_soyad}: işlemler`}
                                sheetTitle={a.ad_soyad}
                                items={[
                                  { label: 'Burs kararı', icon: Award, onClick: () => setPencere({ karar: a }), show: degisir && a.puan !== null },
                                  { label: 'Puanı düzenle', icon: Pencil, onClick: () => setPencere({ elle: a }), show: degisir },
                                  { label: 'Sonucu geri çek', icon: Undo2, danger: true, onClick: () => void geriCek(a), show: !!a.sonuc_at },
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
        </>
      )}
      <Suspense fallback={null}>
        {pencere === 'puan' && liste && <PuanPenceresi sinav={sinav} adaylar={liste} onClose={() => setPencere(null)} onBitti={bitti} />}
        {pencere === 'gonder' && liste && <SonucGonderPenceresi sinav={sinav} adaylar={duzeyde} onClose={() => setPencere(null)} onBitti={bitti} />}
        {pencere && typeof pencere === 'object' && 'karar' in pencere && <KararPenceresi sinav={sinav} adaylar={[pencere.karar]} onClose={() => setPencere(null)} onBitti={bitti} />}
        {pencere && typeof pencere === 'object' && 'elle' in pencere && <ElPuanPenceresi sinav={sinav} aday={pencere.elle} onClose={() => setPencere(null)} onBitti={bitti} />}
      </Suspense>
    </div>
  );
};
