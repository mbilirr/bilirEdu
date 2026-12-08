// Aşama 491: Koçluk grubu › öğrenci ayrıntısı. Öğrenci başka sınıfta olduğu için Öğrenci 360° penceresi koça açılmaz;
// bu pencere yalnız akademik başarıyı gösterir: son denemeler, hedef puan (koç yazabilir), son 14 gün soru çözümü, uyarılar.
// İletişim bilgisi, yoklama, etüt yok.
// Aşama 499: grubun koçuna "Verdiğiniz soru hedefleri" bölümü (KocSoruHedefleri).
// Aşama 504: "Öz değerlendirme" ve "Öğretmen görüşleri" (KocOgrenciEki; sql/504 yoksa bölüm çizilmez).
// Aşama 505: uyarıya "İlgilendim" (kısa sonuç notuyla kapatır; koç ya da bütün grupları okuyan, açık grupta).
//   Uyarının imzası yoksa (sql/505 kurulu değil) düğme çıkmaz.
// Aşama 509: "Son denemeler"in altında öğrencinin önceki düzey denemeleri (sınıf atladıysa geçen yılın; karşılaştırmaya girmez).
// Aşama 507: hedef puanın altında "Hedefi X yazdı · tarih"; başkasının hedefi değişecekse önce onay sorulur.
// Aşama 526: ÖĞRENCİ DOSYASI — geniş pencere, üstte renkli özet kutuları, sekmeler: Özet, Plan (hafta ileri/geri), Soru,
//   Deneme (ders netleri), Ödev · Etüt, Devamsızlık, Koçluk (not, görüşme, görüş, öz değerlendirme). Veri sql/526'dan;
//   CANLI: plan sinyali, deneme / yoklama / koçluk sinyalleri, sekmeye dönüş ve görünürken dakikada bir yenilenir.
// Aşama 534: tamSayfa verilirse aynı içerik tam sayfa çizilir (Koçluk › Öğrenciler seçimi); pencerede "Tam sayfa" düğmesi.
// Aşama 535: "Kazanımlar" sekmesi (KazanimSekmesi; Deneme Analizi karnesiyle aynı hesap, plana aktarma koçta).
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { usePlanCanli } from '../../../lib/planCanli';
import { DenemeSekmesi, DevamSekmesi, DosyaKutulari, OdevEtutSekmesi, PlanSekmesi, SoruSekmesi, type DosyaSekme } from './OgrenciDosyasi';
import type { ClassGroup, Student } from '../../../types';
import { lazyNamed } from '../../../lib/lazyLoad';
import { Check, Maximize2, Target, User } from 'lucide-react';
import { KoclukGeri } from './KoclukGeri';
import { Modal, PageHeader, Segmented, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukHedefKaydet, koclukOgrenciAyrinti, koclukOgrenciDosya, koclukUyariKapat } from '../../../services/koclukService';
import { appConfirm } from '../../../lib/appDialog';
import { hedefKimYazisi, hedefOnayGerekir, hedefOrani, hedefeKalan, kisaTarih, netYaz, puanYaz, uyariAciklamasi, uyariKapatilir, KAPANIS_EN_COK, ymdEkle, type KoclukAyrinti, type KoclukDosya, type KoclukUyariKaydi } from '../../../lib/kocluk';
import { classBtnCls, classCtrlCls } from '../ogrenciler/ortak';

const KocOgrenciEki = lazyNamed<React.ComponentProps<typeof import('./KocOgrenciEki').default>>(() => import('./KocOgrenciEki'), 'default'); // Aşama 504
const KazanimSekmesi = lazyNamed<React.ComponentProps<typeof import('./KazanimSekmesi').default>>(() => import('./KazanimSekmesi'), 'default'); // Aşama 535
const KocSoruHedefleri = lazyNamed<React.ComponentProps<typeof import('./KocSoruHedefleri').default>>(() => import('./KocSoruHedefleri'), 'default');

const Baslik: React.FC<{ children: React.ReactNode }> = ({ children }) => <h3 className="ui-eyebrow mb-1.5">{children}</h3>;
const DOSYA_TABLOLARI = ['deneme_results', 'deneme_exams', 'ders_yoklama_oturum', 'kocluk'] as const; // Aşama 526 (modül düzeyinde sabit)
const CANLI_YEDEK_MS = 60_000; // görünürken dakikada bir (ödev / etüt / soru sinyali başka kurumdan gelmeyebilir)

export const OgrenciPenceresi: React.FC<{ acik: boolean; grupId: string; ogrenciId: string | null; ilkSekme?: DosyaSekme; yazar: boolean; koc?: { ogrenci: Student; siniflar: ClassGroup[] } | null; ekVar?: boolean; surum?: number; uyariKapatir?: boolean; tamSayfa?: { geri: string; grupAd?: string } | null; planOgrenci?: Student | null; onTamSayfa?: (() => void) | null; onKapat: () => void; onDegisti: () => void }> = ({ acik, grupId, ogrenciId, ilkSekme, yazar, koc, ekVar, surum = 0, uyariKapatir = false, tamSayfa = null, planOgrenci = null, onTamSayfa = null, onKapat, onDegisti }) => {
  const [a, setA] = useState<KoclukAyrinti | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [hedef, setHedef] = useState('');
  const [bekle, setBekle] = useState(false);
  const istek = useRef(0);
  // Aşama 505: "İlgilendim" satırı (hangi uyarı açık, sonuç notu) ve ek bölümün yerel yenileme sayacı
  const [kapat, setKapat] = useState<{ kod: string; imza: string; sonuc: string } | null>(null);
  const [kapatBekle, setKapatBekle] = useState(false);
  const [ekSurum, setEkSurum] = useState(0);
  // Aşama 526: öğrenci dosyası
  const [sekme, setSekme] = useState<DosyaSekme>('ozet');
  const [dosya, setDosya] = useState<KoclukDosya | null>(null);
  const [dosyaHata, setDosyaHata] = useState<string | null>(null);
  const [dosyaBekle, setDosyaBekle] = useState(false);
  const dosyaBas = useRef<string | null>(null);
  const dosyaIstek = useRef(0);
  const okuDosya = useCallback(async () => {
    if (!ogrenciId) return;
    const no = ++dosyaIstek.current;
    setDosyaBekle(true);
    try {
      const v = await koclukOgrenciDosya(grupId, ogrenciId, dosyaBas.current);
      if (no !== dosyaIstek.current) return;
      setDosya(v);
      setDosyaHata(null);
    } catch (e: any) {
      if (no === dosyaIstek.current) setDosyaHata(e?.message || 'Öğrenci dosyası okunamadı.');
    } finally {
      if (no === dosyaIstek.current) setDosyaBekle(false);
    }
  }, [grupId, ogrenciId]);
  const hafta = (yon: -1 | 1 | 0) => {
    if (!dosya) return;
    dosyaBas.current = yon === 0 ? null : ymdEkle(dosya.bas, yon * 7);
    void okuDosya();
  };

  const oku = useCallback(async () => {
    if (!ogrenciId) return;
    const no = ++istek.current;
    setHata(null);
    try {
      const v = await koclukOgrenciAyrinti(grupId, ogrenciId);
      if (no !== istek.current) return;
      setA(v);
      setHedef(v.hedef == null ? '' : String(v.hedef));
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Öğrenci bilgisi okunamadı.');
    }
  }, [grupId, ogrenciId]);
  useEffect(() => {
    if (!acik) return;
    setA(null);
    setKapat(null);
    setSekme(ilkSekme || 'ozet'); // Aşama 636: bildirimden gelince ilgili sekme (yoksa / kapalıysa Özet)
    setDosya(null);
    setDosyaHata(null);
    dosyaBas.current = null;
    void oku();
    void okuDosya();
  }, [acik, oku, okuDosya, ilkSekme]);

  // Aşama 526: CANLI — sinyal gelince, sekmeye dönünce ve görünürken dakikada bir ikisi birlikte yeniden okunur
  const yenile = useCallback(() => {
    void oku();
    void okuDosya();
  }, [oku, okuDosya]);
  const tabloSurum = useTabloSurumu(DOSYA_TABLOLARI, acik && !!ogrenciId);
  const ilkSurum = useRef(true);
  useEffect(() => {
    if (ilkSurum.current) {
      ilkSurum.current = false;
      return;
    }
    if (acik) yenile();
  }, [tabloSurum, surum]); // eslint-disable-line react-hooks/exhaustive-deps
  usePlanCanli(acik && !!ogrenciId, () => void okuDosya(), { studentId: ogrenciId, toplaMs: 1500 });
  useEffect(() => {
    if (!acik) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') yenile();
    }, CANLI_YEDEK_MS);
    const don = () => document.visibilityState === 'visible' && yenile();
    document.addEventListener('visibilitychange', don);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', don);
    };
  }, [acik, yenile]);

  // Aşama 505
  const uyariKapat = async (u: KoclukUyariKaydi) => {
    if (!ogrenciId || !kapat || !u.imza || kapatBekle) return;
    const sonuc = kapat.sonuc.trim();
    if (sonuc.length < 3) {
      hataBildir('Ne yaptığınızı kısaca yazın', 'Örn. Öğrenciyle konuştum, haftalık plan yapıldı.');
      return;
    }
    setKapatBekle(true);
    try {
      await koclukUyariKapat(grupId, ogrenciId, u.kod, u.imza, sonuc);
      basariBildir('Uyarı kapatıldı', 'Durum değişirse (yeni deneme, yeni hafta) yeniden açılır.');
      setKapat(null);
      setEkSurum((n) => n + 1);
      await oku();
      onDegisti();
    } catch (e: any) {
      hataBildir('Uyarı kapatılamadı', e?.message);
    } finally {
      setKapatBekle(false);
    }
  };
  const ekDegisti = () => {
    void oku();
    onDegisti();
  };

  const kaydet = async (sil = false) => {
    if (!ogrenciId) return;
    const puan = sil ? null : Number(hedef.replace(',', '.'));
    if (!sil && (!hedef.trim() || !Number.isFinite(puan as number) || (puan as number) < 0 || (puan as number) > 500)) {
      hataBildir('Hedef puan geçersiz', '0 ile 500 arasında bir puan yazın.');
      return;
    }
    // Aşama 507: deneme hedefi öğrenci başına tektir; başkasının yazdığı hedef sessizce değişmesin
    if (a && hedefOnayGerekir(a.hedef_bilgi, a.hedef, puan)) {
      const kim = hedefKimYazisi(a.hedef_bilgi);
      const tamam = await appConfirm({
        title: sil ? 'Hedef silinsin mi?' : 'Hedef değişsin mi?',
        message: `${kim}. Öğrencinin tek bir deneme hedefi vardır; ${sil ? 'silerseniz' : 'değiştirirseniz'} herkes yeni hâlini görür.`,
        confirmText: sil ? 'Evet, sil' : 'Evet, değiştir',
        danger: sil,
      });
      if (!tamam) return;
    }
    setBekle(true);
    try {
      await koclukHedefKaydet(grupId, ogrenciId, puan);
      basariBildir(sil ? 'Hedef silindi' : 'Hedef kaydedildi');
      await oku();
      onDegisti();
    } catch (e: any) {
      hataBildir('Hedef kaydedilemedi', e?.message);
    } finally {
      setBekle(false);
    }
  };

  const son = a?.sinavlar.find((s) => s.puan !== null) || null;
  const kalan = a ? hedefeKalan({ puan: son?.puan ?? null, hedef: a.hedef }) : null;
  const azami = a?.soru ? Math.max(1, ...a.soru.hafta) : 1;
  // Aşama 526: açık bölümlere göre sekmeler
  const sekmeler: Array<{ value: DosyaSekme; label: string }> = [{ value: 'ozet', label: 'Özet' }];
  if (dosya?.plan_acik) sekmeler.push({ value: 'plan', label: 'Plan' });
  if (a?.soru_acik) sekmeler.push({ value: 'soru', label: 'Soru' });
  if (a?.deneme_acik && dosya) sekmeler.push({ value: 'deneme', label: 'Deneme' });
  if (a?.deneme_acik) sekmeler.push({ value: 'kazanim', label: 'Kazanımlar' }); // Aşama 535
  if (dosya && (dosya.odev_acik || dosya.etut_acik)) sekmeler.push({ value: 'odev', label: dosya.odev_acik && dosya.etut_acik ? 'Ödev · Etüt' : dosya.odev_acik ? 'Ödev' : 'Etüt' });
  if (dosya?.devam_acik) sekmeler.push({ value: 'devam', label: 'Devamsızlık' });
  if (ekVar) sekmeler.push({ value: 'kocluk', label: 'Koçluk' });
  const gorunen: DosyaSekme = sekmeler.some((x) => x.value === sekme) ? sekme : 'ozet';

  const aciklama = a ? (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{[a.sinif, a.duzey ? `${a.duzey}. sınıf` : ''].filter(Boolean).join(' · ')}</span>
            {dosya?.ortak && <span className="ui-chip ui-chip-info">İki kurumda ortak</span>}
            <span className="inline-flex items-center gap-1 text-success-fg font-semibold" title="Değişiklikler kendiliğinden gelir">
              <span className="relative inline-flex w-2 h-2" aria-hidden>
                <span className="absolute inset-0 rounded-full bg-success opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex w-2 h-2 rounded-full bg-success" />
              </span>
              Canlı
            </span>
          </span>
        ) : undefined;

  const govde = hata ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !a ? (
        <Yukleniyor satir={4} />
      ) : (
        <div className="space-y-4">
          {dosya && <DosyaKutulari d={dosya} onSekme={setSekme} />}
          {sekmeler.length > 1 && (
            <div className="-mx-1 px-1 overflow-x-auto">
              <Segmented<DosyaSekme> size="sm" value={gorunen} onChange={setSekme} items={sekmeler.map((x) => ({ ...x, id: `kocluk-dosya-${x.value}` }))} />
            </div>
          )}
          <div className="min-h-[18rem]">
          {gorunen === 'plan' && dosya && <PlanSekmesi d={dosya} bekle={dosyaBekle} onHafta={hafta} />}
          {gorunen === 'soru' && (
            <div className="space-y-5">
              {dosya ? <SoruSekmesi d={dosya} /> : dosyaHata && <YuklemeHatasi mesaj={dosyaHata} onTekrar={okuDosya} />}
              {koc && koc.ogrenci.id === a.id && (
                <Suspense fallback={null}>
                  <KocSoruHedefleri grupId={grupId} ogrenci={koc.ogrenci} siniflar={koc.siniflar} />
                </Suspense>
              )}
            </div>
          )}
          {gorunen === 'deneme' && dosya && <DenemeSekmesi d={dosya} />}
          {gorunen === 'kazanim' && (
            <Suspense fallback={<Yukleniyor satir={4} />}>
              <KazanimSekmesi grupId={grupId} ogrenciId={a.id} planOgrenci={planOgrenci && planOgrenci.id === a.id ? planOgrenci : null} surum={surum + tabloSurum} />
            </Suspense>
          )}
          {gorunen === 'odev' && dosya && <OdevEtutSekmesi d={dosya} />}
          {gorunen === 'devam' && dosya && <DevamSekmesi d={dosya} />}
          {gorunen === 'kocluk' && ekVar && (
            <Suspense fallback={<Yukleniyor satir={3} />}>
              <KocOgrenciEki grupId={grupId} ogrenciId={a.id} ogrenciAd={a.ad} sinif={a.sinif} surum={surum + ekSurum} onDegisti={ekDegisti} />
            </Suspense>
          )}
          {gorunen === 'ozet' && (
          <div className="space-y-5">
          {dosyaHata && !dosya && <p className="text-xs text-warning-fg">{dosyaHata}</p>}
          {a.uyarilar.length > 0 && (
            <section aria-label="Uyarılar">
              <Baslik>Uyarılar</Baslik>
              {uyariKapatir && a.uyarilar.some(uyariKapatilir) ? (
                <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {a.uyarilar.map((u, i) => {
                    const acikMi = !!kapat && kapat.kod === u.kod && kapat.imza === u.imza;
                    return (
                      <li key={`${u.kod}-${u.imza || i}`} className="px-3 py-2 text-xs">
                        <div className="flex items-center gap-2 min-h-8">
                          <span className="w-1.5 h-1.5 rounded-full bg-warning shrink-0" aria-hidden />
                          <span className="min-w-0 flex-1 font-semibold text-warning-fg">{uyariAciklamasi(u)}</span>
                          {uyariKapatilir(u) && !acikMi && (
                            <button type="button" className={classBtnCls('ui-btn-secondary')} disabled={kapatBekle} onClick={() => setKapat({ kod: u.kod, imza: u.imza!, sonuc: '' })}>
                              <Check className="w-3.5 h-3.5" aria-hidden /> İlgilendim
                            </button>
                          )}
                        </div>
                        {acikMi && (
                          <form
                            className="mt-2 flex flex-col sm:flex-row sm:items-center gap-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void uyariKapat(u);
                            }}
                          >
                            <input
                              className={cx(classCtrlCls, 'flex-1 min-w-0')}
                              value={kapat!.sonuc}
                              maxLength={KAPANIS_EN_COK}
                              disabled={kapatBekle}
                              onChange={(e) => setKapat((k) => (k ? { ...k, sonuc: e.target.value } : k))}
                              placeholder="Ne yaptınız? Örn. Öğrenciyle konuştum, plan yapıldı."
                              aria-label="Yapılan"
                              autoComplete="off"
                              autoFocus
                            />
                            <span className="flex items-center justify-end gap-2">
                              <button type="button" className={classBtnCls('ui-btn-secondary')} disabled={kapatBekle} onClick={() => setKapat(null)}>
                                Vazgeç
                              </button>
                              <button type="submit" className={classBtnCls('ui-btn-primary')} disabled={kapatBekle || kapat!.sonuc.trim().length < 3}>
                                {kapatBekle ? 'Kapatılıyor' : 'Kapat'}
                              </button>
                            </span>
                          </form>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <ul className="space-y-1">
                  {a.uyarilar.map((u, i) => (
                    <li key={i} className="flex items-center gap-2 text-xs text-warning-fg font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-warning shrink-0" aria-hidden />
                      {uyariAciklamasi(u)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {a.deneme_acik && (
            <section aria-label="Son denemeler">
              <Baslik>Son denemeler</Baslik>
              {a.sinavlar.length === 0 ? (
                <p className="text-xs text-muted">Bu düzey için yayımlanmış deneme yok.</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
                  {a.sinavlar.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-fg truncate" title={s.ad}>{s.ad}</span>
                        <span className="block text-muted">{kisaTarih(s.tarih)}</span>
                      </span>
                      {s.net === null ? (
                        <span className="ui-chip ui-chip-neutral">Girmedi</span>
                      ) : (
                        <span className="text-right tabular-nums">
                          <span className="block text-sm font-semibold text-fg">{netYaz(s.net)} <span className="text-xs font-normal text-muted">net</span></span>
                          <span className="block text-muted">{puanYaz(s.puan)} puan</span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!!a.onceki?.length && (
                <div className="mt-2">
                  <p className="text-xs text-muted mb-1">Önceki düzey denemeleri · karşılaştırmaya girmez</p>
                  <ul className="divide-y divide-line rounded-xl border border-dashed border-line overflow-hidden">
                    {a.onceki.map((s) => (
                      <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-fg-2 truncate" title={s.ad}>{s.ad}</span>
                          <span className="block text-muted">{[s.duzey ? `${s.duzey}. sınıf` : '', kisaTarih(s.tarih)].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="text-right tabular-nums text-muted">
                          <span className="block text-sm font-semibold text-fg-2">{netYaz(s.net)} <span className="text-xs font-normal">net</span></span>
                          <span className="block">{puanYaz(s.puan)} puan</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {a.deneme_acik && (
            <section aria-label="Hedef puan">
              <Baslik>Hedef puan</Baslik>
              {a.hedef !== null && son?.puan != null && (
                <div className="mb-2">
                  <span className="block h-1.5 rounded-full bg-surface-3 overflow-hidden" aria-hidden>
                    <span className={cx('block h-full w-full origin-left rounded-full', kalan !== null && kalan <= 0 ? 'bg-success' : 'bg-brand')} style={{ transform: `scaleX(${hedefOrani({ puan: son.puan, hedef: a.hedef }).toFixed(3)})` }} />
                  </span>
                  <p className="mt-1 text-xs text-muted tabular-nums">
                    Son puan {puanYaz(son.puan)} · hedef {puanYaz(a.hedef)} · {kalan !== null && kalan <= 0 ? 'hedefte' : `${puanYaz(kalan)} puan kaldı`}
                  </p>
                </div>
              )}
              {yazar ? (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void kaydet(false);
                  }}
                >
                  <div className="relative flex-1 min-w-0">
                    <Target className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
                    <input id="kocluk-hedef-puan" className={cx(classCtrlCls, 'pl-8')} inputMode="decimal" value={hedef} onChange={(e) => setHedef(e.target.value)} placeholder="Örn. 470" aria-label="Hedef puan" autoComplete="off" name="hedef-puan" />
                  </div>
                  <button type="submit" disabled={bekle} className={classBtnCls('ui-btn-primary')}>
                    {bekle ? 'Kaydediliyor' : 'Kaydet'}
                  </button>
                  {a.hedef !== null && (
                    <button type="button" disabled={bekle} onClick={() => void kaydet(true)} className={classBtnCls('ui-btn-secondary')}>
                      Sil
                    </button>
                  )}
                </form>
              ) : (
                <p className="text-xs text-muted">{a.hedef === null ? 'Hedef puan girilmemiş.' : `Hedef puan: ${puanYaz(a.hedef)}`}</p>
              )}
              {a.hedef !== null && a.hedef_bilgi && <p className="mt-1 text-xs text-muted">{hedefKimYazisi(a.hedef_bilgi)}</p>}
            </section>
          )}

          {a.soru_acik && a.soru && (
            <section aria-label="Soru çözümü">
              <Baslik>Soru çözümü · son 14 gün</Baslik>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-2xl font-bold tabular-nums text-fg">{a.soru.son14}<span className="text-xs font-normal text-muted"> soru</span></p>
                  <p className="text-xs text-muted tabular-nums">
                    {a.soru.dogru} doğru · {a.soru.yanlis} yanlış · {a.soru.bos} boş
                  </p>
                </div>
                <div className="flex items-end gap-1.5 h-12" role="img" aria-label={`Son 4 haftada çözülen soru: ${a.soru.hafta.join(', ')}`}>
                  {a.soru.hafta.map((t, i) => (
                    <span key={i} className="flex flex-col items-center gap-1 justify-end h-full">
                      <span className={cx('w-5 rounded-t-sm', i === a.soru!.hafta.length - 1 ? 'bg-brand' : 'bg-brand/35')} style={{ height: `${Math.max(t > 0 ? 8 : 2, Math.round((t / azami) * 100))}%` }} title={`${t} soru`} />
                    </span>
                  ))}
                </div>
              </div>
              <p className="mt-1 text-xs text-muted">Çubuklar: son 4 hafta (en sağ: bu hafta).</p>
            </section>
          )}

          </div>
          )}
          </div>
        </div>
      );

  // Aşama 534: tam sayfa (Koçluk › Öğrenciler seçimi ya da pencereden "Tam sayfa")
  if (tamSayfa) {
    return (
      <div className="space-y-4">
        <KoclukGeri onClick={onKapat} id="kocluk-ogrenci-geri">{tamSayfa.geri}</KoclukGeri>
        <PageHeader icon={User} tone="brand" ust={tamSayfa.grupAd ? `Koçluk · ${tamSayfa.grupAd}` : 'Koçluk'} title={a?.ad || 'Öğrenci'} description={aciklama} />
        <div className="ui-card p-4 sm:p-5">{govde}</div>
      </div>
    );
  }

  return (
    <Modal
      open={acik}
      onClose={() => !bekle && onKapat()}
      size="xl"
      icon={User}
      tone="brand"
      title={a?.ad || 'Öğrenci'}
      description={aciklama}
      footer={
        <>
          {onTamSayfa && (
            <button type="button" id="kocluk-ogrenci-tam" onClick={onTamSayfa} disabled={bekle} className={classBtnCls('ui-btn-secondary')} title="Öğrenci dosyasını tam sayfada aç">
              <Maximize2 className="w-3.5 h-3.5" aria-hidden /> Tam sayfa
            </button>
          )}
          <button type="button" onClick={onKapat} disabled={bekle} className={classBtnCls('ui-btn-secondary')}>
            Kapat
          </button>
        </>
      }
    >
      {govde}
    </Modal>
  );
};
export default OgrenciPenceresi;
