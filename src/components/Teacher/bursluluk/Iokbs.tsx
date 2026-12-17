// ============================================================================
// Aşama 759: İOKBS — kurum öğrencilerinin MEB bursluluk sınavı (İOKBS) sürecini izleme.
//  Takvim Sınavlar sayfasındaki İOKBS kaydından gelir; öğrenciler kurum kaydından seçilir (5-7, 9-11).
//  Satırda adımlar (Başvurdu · Belgesi alındı · Sınava girdi) tek dokunuşla işaretlenir; puan ve sonuç penceresinde.
//  Excel'e aktarılabilir. TC / e-Okul bilgisi tutulmaz. Liste 50'şer gösterilir.
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Download, Pencil, Plus, Search, Trash2, UserCheck } from 'lucide-react';
import { EmptyState, cx } from '../../ui/kit';
import { MoreMenu } from '../../ui/MoreMenu';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox, inputCls } from '../FormParts';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { lazyNamed } from '../../../lib/lazyLoad';
import { trFold } from '../../../lib/importNormalize';
import { IOKBS_ADIMLARI, tarihYaz, type BursIokbsSatiri, type BursSinav, type IokbsAdim } from '../../../lib/bursluluk/tipler';
import { bursIokbsAdaylari, bursIokbsEkle, bursIokbsKaydet, bursIokbsListe, bursIokbsSil } from '../../../services/burslulukService';
import type { OgrenciKaynagi } from './OgrenciSecPenceresi';

const OgrenciSecPenceresi = lazyNamed(() => import('./OgrenciSecPenceresi'), 'OgrenciSecPenceresi');
const IokbsPenceresi = lazyNamed(() => import('./IokbsPenceresi'), 'IokbsPenceresi');

const KAYNAK: OgrenciKaynagi = {
  oku: bursIokbsAdaylari,
  ekle: bursIokbsEkle,
  duzeyYazi: '5-7 ve 9-11. sınıflar',
  bitti: (n) => `${n} öğrenci İOKBS takibine eklendi`,
};

export const sonucYazi = (b: boolean | null) => (b === null ? { ad: 'Açıklanmadı', ton: 'ui-chip-neutral' } : b ? { ad: 'Burs kazandı', ton: 'ui-chip-success' } : { ad: 'Kazanamadı', ton: 'ui-chip-warning' });

export const Iokbs: React.FC<{ liste: BursSinav[]; yenile: () => Promise<void> | void; onSinavlar: () => void }> = ({ liste: sinavlar, yenile, onSinavlar }) => {
  const iokbs = useMemo(() => sinavlar.filter((s) => s.tur === 'iokbs'), [sinavlar]);
  const [secili, setSecili] = useState<string | null>(null);
  const sinav = iokbs.find((s) => s.id === secili) || iokbs.find((s) => s.durum !== 'kapandi') || iokbs[0] || null;
  const [liste, setListe] = useState<BursIokbsSatiri[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [ara, setAra] = useState('');
  const [pencere, setPencere] = useState<'ekle' | BursIokbsSatiri | null>(null);
  const sinavId = sinav?.id;

  const oku = useCallback(() => {
    if (!sinavId) return;
    return bursIokbsListe(sinavId)
      .then((l) => {
        setListe(l);
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'İOKBS listesi okunamadı.'));
  }, [sinavId]);
  useEffect(() => {
    setListe(null);
    void oku();
  }, [oku]);

  const gorunen = useMemo(() => {
    const q = trFold(ara.trim());
    return (liste || []).filter((o) => !q || trFold(o.ad).includes(q) || trFold(o.sinif).includes(q));
  }, [liste, ara]);
  const sayfa = usePagedList(gorunen, `${sinavId}|${ara}`);
  const sayi = useMemo(() => {
    const l = liste || [];
    return { basvuru: l.filter((o) => o.adim?.basvuru).length, girdi: l.filter((o) => o.adim?.girdi).length, burs: l.filter((o) => o.burs).length };
  }, [liste]);

  const bitti = async () => {
    setPencere(null);
    await Promise.all([oku(), yenile()]);
  };
  // Adım tek dokunuşla değişir; ekranda hemen görünür, hata olursa liste yeniden okunur
  const adimDegistir = async (o: BursIokbsSatiri, k: keyof IokbsAdim) => {
    const adim = { ...o.adim, [k]: !o.adim?.[k] };
    setListe((l) => (l || []).map((x) => (x.id === o.id ? { ...x, adim } : x)));
    try {
      await bursIokbsKaydet({ id: o.id, adim, puan: o.puan, burs: o.burs, notu: o.notu });
    } catch (e) {
      hataBildir('Kaydedilemedi', e instanceof Error ? e.message : undefined);
      void oku();
    }
  };
  const sil = async (o: BursIokbsSatiri) => {
    const evet = await appConfirm({ title: 'Takipten çıkarılsın mı?', message: `${o.ad} İOKBS listesinden çıkarılır (öğrenci kaydı değişmez).`, confirmText: 'Çıkar', danger: true });
    if (!evet) return;
    try {
      await bursIokbsSil([o.id]);
      basariBildir('Takipten çıkarıldı');
      await bitti();
    } catch (e) {
      hataBildir('Çıkarılamadı', e instanceof Error ? e.message : undefined);
    }
  };
  const excel = async () => {
    if (!sinav || !liste) return;
    const XLSX = await import('xlsx');
    const satir = liste.map((o) => [o.ad, o.sinif, ...IOKBS_ADIMLARI.map((a) => (o.adim?.[a.k] ? 'Evet' : '')), o.puan ?? '', sonucYazi(o.burs).ad, o.notu]);
    const ws = XLSX.utils.aoa_to_sheet([['Ad Soyad', 'Sınıf', ...IOKBS_ADIMLARI.map((a) => a.ad), 'Puan', 'Sonuç', 'Not'], ...satir]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'İOKBS');
    XLSX.writeFile(wb, `IOKBS_Takip_${sinav.yil || 'liste'}.xlsx`);
  };

  if (!sinav)
    return (
      <div className="ui-card">
        <EmptyState
          icon={UserCheck}
          title="Önce İOKBS takvimini ekleyin"
          description="Sınavlar sayfasında “İOKBS ekle” ile yılın başvuru ve sınav tarihlerini girin; öğrencileri burada izleyin."
          action={
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={onSinavlar}>
              Sınavlar
            </button>
          }
        />
      </div>
    );
  const kapali = sinav.durum === 'kapandi';
  const tarihler = (['basvuru_bas', 'basvuru_bit', 'sinav', 'sonuc'] as const).map((k) => ({ k, t: sinav.iokbs?.[k] }));
  const TARIH_AD = { basvuru_bas: 'Başvuru başlar', basvuru_bit: 'Başvuru biter', sinav: 'Sınav', sonuc: 'Sonuç' } as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {iokbs.length > 1 ? (
          <div className="w-full sm:w-64">
            <SelectBox aria-label="İOKBS yılı" value={sinav.id} onChange={(e) => setSecili(e.target.value)}>
              {iokbs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.ad}
                </option>
              ))}
            </SelectBox>
          </div>
        ) : (
          <p className="text-xs text-muted">
            {sinav.ad} · {liste?.length ?? 0} öğrenci · {sayi.basvuru} başvurdu · {sayi.girdi} sınava girdi · {sayi.burs} burs kazandı
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => void excel()} disabled={!liste?.length}>
            <Download className="w-3.5 h-3.5" aria-hidden /> Excel
          </button>
          {!kapali && (
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere('ekle')}>
              <Plus className="w-3.5 h-3.5" aria-hidden /> Öğrenci ekle
            </button>
          )}
        </div>
      </div>
      <ol className="ui-card grid grid-cols-2 sm:grid-cols-4 gap-2 p-3">
        {tarihler.map((x) => (
          <li key={x.k} className="rounded-lg bg-surface-2 px-2.5 py-2 text-xs">
            <span className="block text-muted">{TARIH_AD[x.k]}</span>
            <span className="font-semibold text-fg tabular-nums">{tarihYaz(x.t, false) || 'girilmedi'}</span>
          </li>
        ))}
      </ol>
      {hata && !liste ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !liste ? (
        <Yukleniyor metin="Liste yükleniyor…" />
      ) : !liste.length ? (
        <div className="ui-card">
          <EmptyState icon={UserCheck} title="Takipte öğrenci yok" description="Başvuracak öğrencileri kurum kaydından seçin; başvuru, belge ve sınav adımlarını buradan izleyin." />
        </div>
      ) : (
        <div className="ui-card overflow-hidden">
          <div className="p-3 border-b border-line">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
              <input className={cx(inputCls, 'pl-8')} value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Ad ya da sınıf ara" aria-label="Öğrenci ara" />
            </div>
          </div>
          {!gorunen.length ? (
            <p className="px-4 py-8 text-center text-xs text-muted">Aramaya uyan öğrenci yok.</p>
          ) : (
            <ul className="divide-y divide-line">
              {sayfa.visible.map((o) => {
                const s = sonucYazi(o.burs);
                return (
                  <li key={o.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                    <div className="min-w-0 sm:w-56">
                      <p className="truncate text-xs font-medium text-fg">{o.ad}</p>
                      <p className="text-xs text-muted">
                        {o.sinif}
                        {o.notu ? ` · ${o.notu}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {IOKBS_ADIMLARI.map((a) => (
                        <button
                          key={a.k}
                          type="button"
                          className={cx('ui-chip', o.adim?.[a.k] ? 'ui-chip-success' : 'ui-chip-neutral')}
                          aria-pressed={!!o.adim?.[a.k]}
                          disabled={kapali}
                          onClick={() => void adimDegistir(o, a.k)}
                        >
                          {o.adim?.[a.k] && <Check className="w-3 h-3" aria-hidden />}
                          {a.ad}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 sm:ml-auto">
                      <span className="text-xs tabular-nums text-fg-2">{o.puan === null ? '—' : String(o.puan).replace('.', ',')}</span>
                      <span className={cx('ui-chip', s.ton)}>{s.ad}</span>
                      {!kapali && (
                        <MoreMenu
                          ariaLabel={`${o.ad}: işlemler`}
                          sheetTitle={o.ad}
                          items={[
                            { label: 'Puan ve sonuç', icon: Pencil, onClick: () => setPencere(o) },
                            { label: 'Takipten çıkar', icon: Trash2, danger: true, onClick: () => void sil(o) },
                          ]}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
        </div>
      )}
      <p className="text-xs text-muted">Başvuruyu veli e-Okul Veli Bilgilendirme Sistemi'nden yapar; burada TC kimlik numarası ya da şifre tutulmaz.</p>
      <Suspense fallback={null}>
        {pencere === 'ekle' && <OgrenciSecPenceresi sinav={sinav} kaynak={KAYNAK} onClose={() => setPencere(null)} onBitti={bitti} />}
        {pencere && typeof pencere === 'object' && <IokbsPenceresi satir={pencere} onClose={() => setPencere(null)} onBitti={bitti} />}
      </Suspense>
    </div>
  );
};
