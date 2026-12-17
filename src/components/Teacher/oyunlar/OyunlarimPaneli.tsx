// ============================================================================
// Aşama 381: Oyunlar — "Oyunlarım" sekmesi: hazırlanan oyunların listesi; yenisini hazırla, ayrıntıyı aç
// Aşama 642 (taslak taslaklar/oyunlar/oyunlar-v1, Mustafa onaylı):
//   • dört sayı kartı (Açık oyun, Bu hafta oynayan, Ortalama başarı, Henüz oynamayan) — lib/oyunOzet tek hesap
//   • süzgeç: Tümü / Açık / Bitti, sınıf, tür, ad arama; liste 50'şer (usePagedList)
//   • her satırda "Bitirdi 18 / 26" çubuğu ve ortalama başarı (oyun_denemeleri RLS ile okunur; sonuç değişince tazelenir)
//   • idare (kurum yöneticisi, Müdür, Müdür Yrd.): Benim | Okul. Okul'da öğretmene / sınıfa göre özet + öğretmen süzgeci.
//     Eskiden idare bütün oyunları "Hazırladığım oyunlar" altında, öğretmen adı olmadan karışık görüyordu.
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Gamepad2, Plus, Search } from 'lucide-react';
import { lazyNamed } from '../../../lib/lazyLoad';
import { EmptyState, Panel, Segmented, StatCard, cx } from '../../ui/kit';
import { Button } from '../../ui/Button';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { SelectBox } from '../FormParts';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { dataService } from '../../../services/dataService';
import { DURUM_AD, MOD_AD, OYUN_LISTE_SINIR, OYUN_LISTE_SINIR_YAZI, OYUN_LISTE_TABLOSU, PEKISTIRME_NOTU, pekistirmeMi, OYUN_SONUC_TABLOSU, birimAd, listKatilimSatirlari, listOyunlar, type KatilimSatiri, type OyunDurum, type OyunKaydi, type OyunMod } from '../../../services/oyunOturumService';
import { kalanGun, katilimHaritasi, oyunlarimOzeti, yuzde } from '../../../lib/oyunOzet';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { MOD_SIMGE, tarihYaz } from './ortak';

const OyunHazirla = lazyNamed<React.ComponentProps<typeof import('./OyunHazirla').OyunHazirla>>(() => import('./OyunHazirla'), 'OyunHazirla');
const OyunDetay = lazyNamed<React.ComponentProps<typeof import('./OyunDetay').OyunDetay>>(() => import('./OyunDetay'), 'OyunDetay');
const OkulOzetiPaneli = lazyNamed<React.ComponentProps<typeof import('./OkulOzetiPaneli').OkulOzetiPaneli>>(() => import('./OkulOzetiPaneli'), 'OkulOzetiPaneli'); // Aşama 642

type DurumSuzgec = 'tum' | 'acik' | 'bitti';
type Kapsam = 'benim' | 'okul';
const norm = (v: string) => v.toLocaleLowerCase('tr-TR');
const kisaTarih = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
};
const DURUM_RENK: Record<OyunDurum, string> = { acik: 'bg-success-soft text-success-fg', doldu: 'bg-warning-soft text-warning-fg', kapali: 'bg-surface-2 text-fg-2' };

/** sınıf başına etkin öğrenci sayısı (oyun da yalnız etkin öğrenciye kurulur: api/_oyun.js) */
function useSinifMevcudu(): (classId: string) => number {
  const ogrenciler = dataService.getStudents();
  return useMemo(() => {
    const m = new Map<string, number>();
    for (const s of ogrenciler) if (!s.status || s.status === 'active') m.set(s.classId, (m.get(s.classId) || 0) + 1);
    return (c: string) => m.get(c) || 0;
  }, [ogrenciler]);
}

export const OyunlarimPaneli: React.FC<{ yeniAc: boolean; onYeniKapandi: () => void }> = ({ yeniAc, onYeniKapandi }) => {
  const idare = dataService.oyunTumunuYonetir();
  const benimId = dataService.getCurrentTeacher()?.auth_user_id || '';
  const [kapsam, setKapsam] = useState<Kapsam>('benim');
  const [liste, setListe] = useState<OyunKaydi[] | null>(null);
  const [katilim, setKatilim] = useState<KatilimSatiri[]>([]);
  const [hata, setHata] = useState<string | null>(null);
  const [acik, setAcik] = useState<string | null>(null);
  const [baslangic, setBaslangic] = useState<import('./OyunHazirla').OyunBaslangic | null>(null);
  const [fDurum, setFDurum] = useState<DurumSuzgec>('tum');
  const [fSinif, setFSinif] = useState('');
  const [fTur, setFTur] = useState<'' | OyunMod>('');
  const [fOgretmen, setFOgretmen] = useState('');
  const [ara, setAra] = useState('');
  const mevcut = useSinifMevcudu();

  // idare "Benim"de yalnız kendi oyunları okunur (RLS idareye hepsini verir); öğretmen zaten yalnız kendisininkini görür
  const olusturan = idare && kapsam === 'benim' ? benimId : undefined;
  const yukle = useCallback(async () => {
    try {
      const l = await listOyunlar(olusturan);
      setListe(l);
      setHata(null);
      setKatilim(await listKatilimSatirlari(l.map((o) => o.id)));
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Oyunlar yüklenemedi.');
    }
  }, [olusturan]);
  // Aşama 386: oyun hazırlanınca / kapatılınca / uzatılınca / silinince liste kendiliğinden tazelenir (sql/386)
  const surum = useTabloSurumu(OYUN_LISTE_TABLOSU);
  useEffect(() => {
    void yukle();
  }, [yukle, surum]);
  // Aşama 642: öğrenci başlayınca / bitirince katılım çubukları tazelenir (sınıfta toplu bitişte tek okuma: 4 sn bekleme)
  const sonucSurum = useTabloSurumu(OYUN_SONUC_TABLOSU, true, 4000);
  useEffect(() => {
    if (!sonucSurum || !liste) return;
    let iptal = false;
    listKatilimSatirlari(liste.map((o) => o.id))
      .then((k) => !iptal && setKatilim(k))
      .catch(() => undefined); // tazeleme olmazsa ekrandaki sayılar kalır
    return () => {
      iptal = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sonucSurum]);

  const harita = useMemo(() => katilimHaritasi(katilim), [katilim]);
  const ozet = useMemo(() => (liste ? oyunlarimOzeti(liste, katilim, mevcut) : null), [liste, katilim, mevcut]);
  const siniflar = useMemo(() => [...new Map((liste || []).map((o) => [o.classId, o.classAd])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'tr', { numeric: true })), [liste]);
  const ogretmenler = useMemo(() => [...new Map((liste || []).map((o) => [o.olusturan, o.olusturanAd || 'Yönetici'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'tr')), [liste]);
  const turler = useMemo(() => [...new Set((liste || []).map((o) => o.mod))], [liste]);

  const suzulen = useMemo(() => {
    const q = norm(ara.trim());
    return (liste || []).filter((o) => {
      if (fDurum === 'acik' && o.durum !== 'acik') return false;
      if (fDurum === 'bitti' && o.durum === 'acik') return false;
      if (fSinif && o.classId !== fSinif) return false;
      if (fTur && o.mod !== fTur) return false;
      if (kapsam === 'okul' && fOgretmen && o.olusturan !== fOgretmen) return false;
      if (q && !norm(o.ad).includes(q)) return false;
      return true;
    });
  }, [liste, fDurum, fSinif, fTur, fOgretmen, ara, kapsam]);
  const sayfa = usePagedList(suzulen, `${kapsam}|${fDurum}|${fSinif}|${fTur}|${fOgretmen}|${ara}`);

  const secili = liste?.find((o) => o.id === acik) || null;
  const okul = idare && kapsam === 'okul';
  const kapsamSecici = idare ? (
    <Segmented<Kapsam>
      size="sm"
      items={[
        { value: 'benim', label: 'Benim' },
        { value: 'okul', label: 'Okul' },
      ]}
      value={kapsam}
      onChange={(k) => kapsamSec(k)}
    />
  ) : null;
  function kapsamSec(k: Kapsam) {
    setKapsam(k);
    setListe(null);
    setFOgretmen('');
  }

  return (
    <>
      {/* Aşama 642: idare Benim | Okul seçer (Okul'da dönem seçimi aynı satırda) */}
      {idare && !okul && <div id="oyun-kapsam">{kapsamSecici}</div>}
      {hata && <YuklemeHatasi mesaj={hata} onTekrar={yukle} />}
      {!hata && liste === null && <Yukleniyor satir={4} metin="Oyunlar yükleniyor…" />}

      {/* Aşama 642: idarenin okul özeti (öğretmene / sınıfa göre); satıra basınca liste o öğretmene süzülür */}
      {okul && (
        <Suspense fallback={<Yukleniyor satir={3} metin="Okul özeti hazırlanıyor…" />}>
          <OkulOzetiPaneli mevcut={mevcut} onOgretmen={(id) => setFOgretmen(id)} ust={<div id="oyun-kapsam">{kapsamSecici}</div>} />
        </Suspense>
      )}

      {liste && ozet && !okul && liste.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" id="oyun-ozet-kartlari">
          <StatCard label="Açık oyun" value={ozet.acik} hint={ozet.enYakinBitis ? `En yakını ${kisaTarih(ozet.enYakinBitis)} kapanıyor` : 'Açık oyun yok'} />
          <StatCard label="Bu hafta oynayan" value={ozet.haftaOynayan} hint={ozet.haftaSinif ? `${ozet.haftaSinif} sınıfta ${ozet.haftaMevcut} öğrenciden` : 'Bu hafta oynayan yok'} />
          {/* Aşama 740 (K3): hafıza ve çark pekiştirmedir, ortalamaya katılmaz */}
          <StatCard
            label="Ortalama başarı"
            value={ozet.basari === null ? '—' : `%${ozet.basari}`}
            hint={ozet.basariDeneme ? `Bitirilen ${ozet.basariDeneme} oyunda${ozet.pekistirmeVar ? ' · hafıza ve çark hariç' : ''}` : ozet.pekistirmeVar ? 'Hafıza ve çark pekiştirme sayılır' : 'Henüz bitiren yok'}
          />
          <StatCard label="Henüz oynamayan" value={ozet.oynamayan} hint="Açık oyunlarda" />
        </div>
      )}

      {liste && (
        <Panel
          title={okul ? 'Okulun oyunları' : 'Hazırladığım oyunlar'}
          description={`${suzulen.length === liste.length ? liste.length : `${suzulen.length} / ${liste.length}`} oyun`}
        >
          {liste.length === 0 ? (
            <EmptyState
              icon={Gamepad2}
              title={okul ? 'Okulda henüz oyun yok' : 'Henüz oyun hazırlanmadı'}
              description={okul ? 'Öğretmenler oyun hazırlayınca burada görünür.' : 'Soru bankasından sorularını seç, öğrencilerine bir bağlantı ya da QR kod ver.'}
              action={
                okul ? undefined : (
                  <Button leftIcon={<Plus className="w-3.5 h-3.5" />} onClick={() => setAcik('yeni')}>
                    Yeni oyun
                  </Button>
                )
              }
            />
          ) : (
            <div className="space-y-4">
              {/* Aşama 740 (B6-01): sessiz kesilme yerine uyarı */}
              {liste.length >= OYUN_LISTE_SINIR && (
                <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning-fg" role="status" id="oyun-liste-sinir">
                  {OYUN_LISTE_SINIR_YAZI}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2.5" id="oyun-suzgec">
                <Segmented<DurumSuzgec>
                  size="sm"
                  items={[
                    { value: 'tum', label: 'Tümü' },
                    { value: 'acik', label: 'Açık' },
                    { value: 'bitti', label: 'Bitti' },
                  ]}
                  value={fDurum}
                  onChange={setFDurum}
                />
                {/* telefonda iki sütun (eşit en), geniş ekranda yan yana */}
                <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto">
                  <SelectBox aria-label="Sınıf" value={fSinif} onChange={(e) => setFSinif(e.target.value)} className="ui-field cursor-pointer w-full sm:w-36">
                    <option value="">Bütün sınıflar</option>
                    {siniflar.map(([id, ad]) => (
                      <option key={id} value={id}>
                        {ad}
                      </option>
                    ))}
                  </SelectBox>
                  {turler.length > 1 && (
                    <SelectBox aria-label="Oyun türü" value={fTur} onChange={(e) => setFTur(e.target.value as '' | OyunMod)} className="ui-field cursor-pointer w-full sm:w-36">
                      <option value="">Bütün türler</option>
                      {turler.map((t) => (
                        <option key={t} value={t}>
                          {MOD_AD[t]}
                        </option>
                      ))}
                    </SelectBox>
                  )}
                  {okul && (
                    <SelectBox aria-label="Öğretmen" value={fOgretmen} onChange={(e) => setFOgretmen(e.target.value)} className="ui-field cursor-pointer w-full sm:w-44" id="oyun-ogretmen-suzgec">
                      <option value="">Bütün öğretmenler</option>
                      {ogretmenler.map(([id, ad]) => (
                        <option key={id} value={id}>
                          {ad}
                        </option>
                      ))}
                    </SelectBox>
                  )}
                </div>
                <div className="relative min-w-0 flex-1 basis-full sm:basis-48">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
                  <input type="search" aria-label="Oyun ara" value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Oyun adı ara" className="ui-field w-full pl-9" />
                </div>
              </div>

              {suzulen.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted">Bu süzgece uyan oyun yok.</p>
              ) : (
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line" id="oyun-listesi">
                  {sayfa.visible.map((o) => {
                    const k = harita.get(o.id);
                    const sinifN = mevcut(o.classId);
                    const bitti = k?.bitti || 0;
                    const pay = sinifN ? Math.min(100, Math.round((bitti / sinifN) * 100)) : 0;
                    const basari = k ? yuzde(k.dogru, k.toplam) : null;
                    const zaman = o.durum === 'acik' ? kalanGun(o.bitis) : tarihYaz(o.createdAt);
                    return (
                      <li key={o.id}>
                        <button
                          type="button"
                          onClick={() => setAcik(o.id)}
                          className="grid w-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 bg-surface px-3.5 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand sm:grid-cols-[2.25rem_minmax(0,1fr)_10rem_4.5rem_6rem] sm:gap-x-4"
                        >
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-2 text-fg-2" title={MOD_AD[o.mod]}>
                            {React.createElement(MOD_SIMGE[o.mod], { className: 'w-4 h-4', 'aria-hidden': true })}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-fg">{o.ad}</span>
                            <span className="block truncate text-xs text-muted">
                              {[MOD_AD[o.mod], o.classAd, `${o.soruSayisi} ${birimAd(o.mod)}`, okul ? o.olusturanAd || 'Yönetici' : '', zaman].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                          <span className={cx('rounded-lg px-2 py-1 text-2xs font-semibold sm:order-last sm:justify-self-end', DURUM_RENK[o.durum])}>{DURUM_AD[o.durum]}</span>
                          <span className="col-span-3 col-start-1 min-w-0 sm:col-span-1 sm:col-start-auto" title={k?.suruyor ? `${k.suruyor} öğrenci oyunu sürdürüyor` : undefined}>
                            <span className="mb-1 flex justify-between text-2xs text-muted tabular-nums">
                              <span>Bitirdi</span>
                              <b className="font-semibold text-fg">
                                {bitti} / {sinifN || '—'}
                              </b>
                            </span>
                            <span className="block h-1.5 overflow-hidden rounded-full bg-surface-2">
                              <span className={cx('block h-full rounded-full', pay >= 75 ? 'bg-success' : pay >= 40 ? 'bg-brand' : 'bg-warning')} style={{ width: `${pay}%` }} />
                            </span>
                          </span>
                          <span className="hidden text-right sm:block">
                            <span className="block text-sm font-bold tabular-nums text-fg">{basari === null ? '—' : `%${basari}`}</span>
                            {/* Aşama 740 (K3) */}
                            <span className="block text-2xs font-semibold text-muted" title={pekistirmeMi(o.mod) ? PEKISTIRME_NOTU : undefined}>
                              {pekistirmeMi(o.mod) ? 'pekiştirme' : 'başarı'}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} id="oyun-daha" />
            </div>
          )}
        </Panel>
      )}

      <Suspense fallback={null}>
        {(yeniAc || acik === 'yeni') && (
          <OyunHazirla
            baslangic={baslangic}
            onClose={() => {
              setAcik(null);
              setBaslangic(null);
              onYeniKapandi();
            }}
            onCreated={(id) => {
              setBaslangic(null);
              onYeniKapandi();
              void yukle().then(() => setAcik(id));
            }}
          />
        )}
        {secili && (
          <OyunDetay
            key={secili.id}
            oyun={secili}
            sinifMevcudu={mevcut(secili.classId)}
            onClose={() => setAcik(null)}
            onChanged={yukle}
            onZayifOyun={(b) => {
              setBaslangic(b);
              setAcik('yeni');
            }}
          />
        )}
      </Suspense>
    </>
  );
};
