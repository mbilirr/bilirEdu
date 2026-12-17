// ============================================================================
// Aşama 761: KAYIT TAKİBİ — sınava girip puan alan dış adayın kuruma kayıt olup olmadığı (kayda dönüşüm).
//  Varsayılan görünüm burs kazananlar (arama listesi). Durum: Aranmadı · Görüşüldü · Kayıt oldu · Vazgeçti; kısa not;
//  kayıt olan aday kurumdaki öğrenci kaydıyla eşleştirilebilir (bilgi yeniden yazılmaz). Sınav kapansa da takip sürer.
//  Veli telefonu yalnız arama içindir (Adaylar sayfasında da görünen bilgi). Liste 50'şer gösterilir.
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { MessageSquare, PhoneCall, Search, Undo2, UserCheck, UserX, Users } from 'lucide-react';
import { EmptyState, cx } from '../../ui/kit';
import { MoreMenu } from '../../ui/MoreMenu';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox, inputCls } from '../FormParts';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { lazyNamed } from '../../../lib/lazyLoad';
import { trFold } from '../../../lib/importNormalize';
import { oranYaz } from '../../../lib/bursluluk/puan';
import { KAYIT_SUZGECLERI, kayitDurumu, kayitOzeti, kayitSuz, telBag, type KayitSuzgec } from '../../../lib/bursluluk/kayit';
import type { BursKayitSatiri, BursSinav, KayitDurum } from '../../../lib/bursluluk/tipler';
import { bursKayitKaydet, bursKayitListe } from '../../../services/burslulukService';
import { BosSinav } from './Adaylar';

const KayitPenceresi = lazyNamed(() => import('./KayitPenceresi'), 'KayitPenceresi');

export const KayitTakibi: React.FC<{ sinav: BursSinav | null; onSinavlar: () => void }> = ({ sinav, onSinavlar }) => {
  const [liste, setListe] = useState<BursKayitSatiri[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [ara, setAra] = useState('');
  const [suzgec, setSuzgec] = useState<KayitSuzgec>('burslu');
  const [duzey, setDuzey] = useState(0);
  const [pencere, setPencere] = useState<{ a: BursKayitSatiri; durum?: KayitDurum } | null>(null);
  const [mesgul, setMesgul] = useState<string | null>(null);
  const sinavId = sinav?.id;

  const oku = useCallback(() => {
    if (!sinavId) return;
    return bursKayitListe(sinavId)
      .then((l) => {
        setListe(l);
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Kayıt takibi okunamadı.'));
  }, [sinavId]);
  useEffect(() => {
    setListe(null);
    setDuzey(0);
    void oku();
  }, [oku]);

  const duzeyde = useMemo(() => (liste || []).filter((a) => !duzey || a.duzey === duzey), [liste, duzey]);
  const ozet = useMemo(() => kayitOzeti(duzeyde), [duzeyde]);
  const gorunen = useMemo(() => {
    const q = trFold(ara.trim());
    return duzeyde.filter((a) => kayitSuz(a, suzgec) && (!q || trFold(a.ad_soyad).includes(q) || a.aday_no.includes(q) || trFold(a.okul).includes(q) || trFold(a.veli_ad).includes(q)));
  }, [duzeyde, ara, suzgec]);
  const sayfa = usePagedList(gorunen, `${sinavId}|${ara}|${suzgec}|${duzey}`);

  const durumYaz = async (a: BursKayitSatiri, d: KayitDurum | null) => {
    setMesgul(a.id);
    try {
      await bursKayitKaydet([a.id], d);
      basariBildir(`${a.ad_soyad}: ${kayitDurumu(d).ad}`);
      await oku();
    } catch (e) {
      hataBildir('Kaydedilemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(null);
    }
  };

  if (!sinav) return <BosSinav onSinavlar={onSinavlar} />;

  const Kutu: React.FC<{ n: string | number; ad: string }> = ({ n, ad }) => (
    <div className="rounded-lg bg-surface-2 px-3 py-2">
      <div className="text-lg font-semibold text-fg tabular-nums">{n}</div>
      <div className="text-xs text-muted">{ad}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">
        {sinav.ad} · sınava girip puan alan {liste?.length ?? 0} dış aday · kurum öğrencileri bu listede yok
      </p>
      {hata && !liste ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !liste ? (
        <Yukleniyor metin="Kayıt takibi yükleniyor…" />
      ) : !liste.length ? (
        <div className="ui-card">
          <EmptyState icon={Users} title="Takip edilecek aday yok" description="Dış adayların puanları Sonuçlar sayfasından girildikten sonra burada kayıt takibi yapılır." />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Kutu n={ozet.burslu} ad="burs kazanan" />
            <Kutu n={ozet.burslu_kayit} ad="burslu kayıt oldu" />
            <Kutu n={ozet.oran === null ? '—' : `%${ozet.oran}`} ad={`dönüşüm${ozet.bursuz_kayit ? ` · +${ozet.bursuz_kayit} bursuz kayıt` : ''}`} />
            <Kutu n={ozet.aranmadi} ad="burslu, aranmadı" />
          </div>
          <div className="ui-card overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 p-3 border-b border-line">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
                <input className={cx(inputCls, 'pl-8')} value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Aday, veli, okul ya da no ara" aria-label="Aday ara" />
              </div>
              <div className="w-full sm:w-56">
                <SelectBox aria-label="Göster" value={suzgec} onChange={(e) => setSuzgec(e.target.value as KayitSuzgec)}>
                  {KAYIT_SUZGECLERI.map((s) => (
                    <option key={s.k} value={s.k}>
                      {s.ad} ({duzeyde.filter((a) => kayitSuz(a, s.k)).length})
                    </option>
                  ))}
                </SelectBox>
              </div>
              {sinav.duzeyler.length > 1 && (
                <div className="w-full sm:w-40">
                  <SelectBox aria-label="Sınıf düzeyi" value={duzey || ''} onChange={(e) => setDuzey(Number(e.target.value) || 0)}>
                    <option value="">Tüm düzeyler</option>
                    {sinav.duzeyler.map((d) => (
                      <option key={d} value={d}>
                        {d}. sınıf
                      </option>
                    ))}
                  </SelectBox>
                </div>
              )}
            </div>
            {!gorunen.length ? (
              <p className="px-4 py-8 text-center text-xs text-muted">{suzgec === 'burslu' && !ara ? 'Bu sınavda burs kazanan dış aday yok.' : 'Süzgece uyan aday yok.'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-fg-2">
                  <thead className="bg-surface-2 text-muted">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Aday
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium hidden md:table-cell">
                        Veli
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Burs
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Durum
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium hidden lg:table-cell">
                        Not
                      </th>
                      <th scope="col" className="px-2 py-2 w-10">
                        <span className="sr-only">İşlemler</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {sayfa.visible.map((a) => {
                      const d = kayitDurumu(a.kayit_durum);
                      const tel = a.anonim ? null : telBag(a.veli_tel);
                      return (
                        <tr key={a.id}>
                          <td className="px-3 py-2 text-fg min-w-[10rem]">
                            <span className="font-medium">{a.ad_soyad}</span>
                            <span className="block text-muted tabular-nums">
                              {a.aday_no} · {a.duzey}. sınıf{a.sira_no ? ` · ${a.sira_no}. sıra` : ''}
                              {a.okul ? ` · ${a.okul}` : ''}
                            </span>
                            {tel && (
                              <a href={tel} className="md:hidden text-brand-fg tabular-nums">
                                {a.veli_tel}
                              </a>
                            )}
                          </td>
                          <td className="px-3 py-2 hidden md:table-cell">
                            {a.veli_ad && <span className="block text-fg">{a.veli_ad}</span>}
                            {tel ? (
                              <a href={tel} className="text-brand-fg tabular-nums whitespace-nowrap">
                                {a.veli_tel}
                              </a>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap font-medium text-fg">{oranYaz(a.karar_oran)}</td>
                          <td className="px-3 py-2">
                            <span className={cx('ui-chip', d.ton)}>{d.ad}</span>
                            {a.ogrenci_ad && (
                              <span className="block mt-0.5 text-muted truncate max-w-[12rem]">
                                {a.ogrenci_ad}
                                {a.ogrenci_sinif ? ` · ${a.ogrenci_sinif}` : ''}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 hidden lg:table-cell max-w-[16rem]">
                            <span className="line-clamp-2 text-fg-2">{a.kayit_not || <span className="text-muted">—</span>}</span>
                          </td>
                          <td className="px-2 py-1">
                            {!a.anonim && (
                              <MoreMenu
                                ariaLabel={`${a.ad_soyad}: kayıt durumu`}
                                sheetTitle={a.ad_soyad}
                                items={[
                                  { label: 'Görüşüldü', icon: PhoneCall, onClick: () => void durumYaz(a, 'gorusuldu'), show: a.kayit_durum !== 'gorusuldu' && mesgul !== a.id },
                                  { label: 'Kayıt oldu…', icon: UserCheck, onClick: () => setPencere({ a, durum: 'kayit_oldu' }), show: mesgul !== a.id },
                                  { label: 'Vazgeçti', icon: UserX, onClick: () => void durumYaz(a, 'vazgecti'), show: a.kayit_durum !== 'vazgecti' && mesgul !== a.id },
                                  { label: 'Not ve ayrıntı', icon: MessageSquare, onClick: () => setPencere({ a }), show: mesgul !== a.id },
                                  { label: 'Aranmadı olarak işaretle', icon: Undo2, danger: true, onClick: () => void durumYaz(a, null), show: a.kayit_durum !== null && mesgul !== a.id },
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
        {pencere && (
          <KayitPenceresi
            aday={pencere.a}
            ilkDurum={pencere.durum}
            onClose={() => setPencere(null)}
            onBitti={async () => {
              setPencere(null);
              await oku();
            }}
          />
        )}
      </Suspense>
    </div>
  );
};
