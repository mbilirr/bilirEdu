// ============================================================================
// Aşama 490/491: KOÇLUK GRUBU SAYFASI. Üstten alta: özet kutuları (grup ortalaması, hedefe ulaşan, soru çözen, dikkat),
// gelişim eğrisi + dikkat gerektirenler, öğrenci tablosu, grupta en zayıf kazanımlar.
// YALNIZ akademik başarı: deneme ve soru çözümü. Net karşılaştırması yalnız AYNI sınıf düzeyinde yapılır (düzey seçici);
// sıralama listesi yoktur, öğrenci kendi geçmişine ve hedefine göre gösterilir. Bütün sayılar tek okumadan gelir
// (sql/491 kocluk_grup_ozet); grup listesindeki sayılarla aynı çekirdekten hesaplanır.
// Senkron: sayfa açılınca, sekmeye dönünce ve deneme / soru verisi değişince (canlı tablo sinyali) yeniden okunur.
// Aşama 504: tabloda "Plan" ve "Hafta" sütunları (kocluk_grup_ek, özetle birlikte okunur). Öz değerlendirme / görüş yanıtı
// gelince kişinin kanalındaki 'kocluk' sinyaliyle, üyelerden birinin planı değişince plan sinyaliyle (yalnız ek) yenilenir.
// Aşama 506: grubun koçu (açık grupta) "Not gönder" ile üyelere not / toplu çağrı yazar (KocMesajPenceresi).
// Aşama 512: son deneme yakın tarihliyse koça "Deneme sonrası" kartı (düşen / girmeyen / yükselen → hazır metinli not).
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, FileSpreadsheet, Send, FileText, Minus, Pencil, TriangleAlert, TrendingUp, UserPlus, Users } from 'lucide-react';
import { MoreMenu } from '../../ui/MoreMenu';
import { dataService } from '../../../services/dataService';
import { trBugun } from '../../../lib/trSaat';
import { EmptyState, PageHeader, Panel, Segmented, cx } from '../../ui/kit';
import { IskeletListe, YuklemeHatasi } from '../../ui/Durum';
import { lazyNamed } from '../../../lib/lazyLoad';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukGrupEki, koclukGrupOzeti, koclukUyeCikar, koclukUyeListesi } from '../../../services/koclukService';
import { usePlanCanli } from '../../../lib/planCanli';
import { useHistoryState } from '../../../lib/useHistoryState';
import {
  bas, denemeSonrasi, denemeSonrasiSablonu, dikkatSirasi, duzeyinZayiflari, duzeylerYazisi, egriNoktalari, farkYaz, farkYonu, grupOrtalamasi, kisaAd, kisaTarih, netYaz, ozetSayilari, rozetSeviyesi, tabloSirasi, uyariAciklamasi,
  uyeOgrencisi, uyeSiniflari,
  type DenemeSonrasiTuru, type KoclukGrup, type KoclukGrupEki, type KoclukGrupEkiOgrenci, type KoclukOgrenci, type KoclukOzet, type KoclukUye,
} from '../../../lib/kocluk';
import { UyeEklePenceresi } from './UyeEklePenceresi';
import { UyeListesiPenceresi } from './UyeListesiPenceresi';
import { OgrenciTablosu } from './OgrenciTablosu';
import { DenemeSonrasiKarti } from './DenemeSonrasiKarti';

import { KoclukGeri } from './KoclukGeri';

const yukle = {
  egri: () => import('./GelisimEgrisi'),
  ogrenci: () => import('./OgrenciPenceresi'),
  zayif: () => import('./ZayifKazanimlar'),
  plan: () => import('./KocPlanGorunumu'),
  not: () => import('./KocMesajPenceresi'), // Aşama 506
};
const GelisimEgrisi = lazyNamed<React.ComponentProps<typeof import('./GelisimEgrisi').default>>(yukle.egri, 'default');
const OgrenciPenceresi = lazyNamed<React.ComponentProps<typeof import('./OgrenciPenceresi').default>>(yukle.ogrenci, 'default');
const ZayifKazanimlar = lazyNamed<React.ComponentProps<typeof import('./ZayifKazanimlar').default>>(yukle.zayif, 'default');
const KocMesajPenceresi = lazyNamed<React.ComponentProps<typeof import('./KocMesajPenceresi').default>>(yukle.not, 'default');
const KocPlanGorunumu = lazyNamed<React.ComponentProps<typeof import('./KocPlanGorunumu').default>>(yukle.plan, 'default');

const CANLI_TABLOLAR = ['deneme_results', 'deneme_exams', 'question_logs', 'kocluk'] as const; // modül düzeyinde sabit (504: 'kocluk' kişinin kanalı)

const Kutu: React.FC<{ e: string; alt?: React.ReactNode; vurgu?: boolean; children: React.ReactNode }> = ({ e, alt, vurgu, children }) => (
  <div className="ui-card ui-card-pad flex flex-col min-w-0">
    <div className="ui-eyebrow truncate">{e}</div>
    <div className={cx('mt-1 text-2xl font-bold tabular-nums tracking-tight', vurgu ? 'text-warning-fg' : 'text-fg')}>{children}</div>
    {alt && <div className="mt-auto pt-1 text-xs text-muted min-w-0">{alt}</div>}
  </div>
);
const Kucuk: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="text-xs font-normal text-muted">{children}</span>;

const duzeyDegeri = (d: number | null | undefined) => Number(d ?? 0);
const duzeyEtiketi = (d: number) => (d ? `${d}. sınıf` : 'Düzey yok');

export const GrupSayfasi: React.FC<{ grup: KoclukGrup; duzenleyebilir: boolean; onGeri: () => void; onDuzenle: () => void; onDegisti: () => void; onOgrenciTamSayfa?: (ogrenciId: string) => void }> = ({ grup, duzenleyebilir, onGeri, onDuzenle, onDegisti, onOgrenciTamSayfa }) => {
  const [ozet, setOzet] = useState<KoclukOzet | null>(null);
  const [ek, setEk] = useState<KoclukGrupEki | null>(null); // Aşama 504
  const [hata, setHata] = useState<string | null>(null);
  const [ekle, setEkle] = useState(false);
  const [uyelerAcik, setUyelerAcik] = useState(false); // Aşama 525
  const [duzeyDeger, setDuzeyDeger] = useState<number | null>(null);
  const [ogrCizgi, setOgrCizgi] = useState<'grup' | 'ogr'>('grup');
  const [acikOgrenci, setAcikOgrenci] = useState<string | null>(null);
  const [notAcik, setNotAcik] = useState(false); // Aşama 506
  const [notIlk, setNotIlk] = useState<{ secili: string[]; baslik: string; metin: string } | null>(null); // Aşama 512
  const istek = useRef(0);
  const yazar = duzenleyebilir && !grup.arsiv_at;
  // Aşama 499: grubun SAHİBİ koç (açık grupta) üyelere soru hedefi ve haftalık plan verir; okuyan idareci/rehber vermez
  const koc = grup.benim && !grup.arsiv_at;
  const planAcilir = koc && dataService.canEditPlans();
  const hedefVerir = koc && dataService.canUseTab('question_tracking') && (dataService.roleCanTeach() || dataService.sectionExplicitAllow('question_tracking'));
  const [plan, setPlan] = useHistoryState<boolean>('kocluk.plan', false);
  const [uyeler, setUyeler] = useState<KoclukUye[] | null>(null);

  const oku = useCallback(async () => {
    const no = ++istek.current;
    try {
      // Aşama 504: ek (plan uyumu, öz değerlendirme) aynı anda okunur; ek okunamazsa sayfa ekisiz açılır
      const [o, e] = await Promise.all([koclukGrupOzeti(grup.id), koclukGrupEki(grup.id).catch(() => null)]);
      if (no !== istek.current) return;
      setOzet(o);
      setEk(e);
      setHata(null);
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Grup özeti okunamadı.');
    }
  }, [grup.id]);
  useEffect(() => {
    setOzet(null);
    setEk(null);
    void oku();
  }, [oku]);
  // Aşama 504: üyelerden birinin planı değişince (görev işaretlendi / gönderildi) yalnız ek yeniden okunur
  const ekIstek = useRef(0);
  const ekOku = useCallback(async () => {
    const no = ++ekIstek.current;
    const e = await koclukGrupEki(grup.id).catch(() => null);
    if (no === ekIstek.current && e) setEk(e);
  }, [grup.id]);
  const uyeKumesi = useMemo(() => new Set((ozet?.ogrenciler || []).map((o) => o.id)), [ozet]);
  usePlanCanli(!!ek?.plan_acik && uyeKumesi.size > 0, () => void ekOku(), { ilgili: (id) => uyeKumesi.has(id), toplaMs: 3000 });
  const ekHarita = useMemo(() => (ek ? new Map<string, KoclukGrupEkiOgrenci>(ek.ogrenciler.map((x) => [x.id, x])) : null), [ek]);
  useEffect(() => {
    const don = () => {
      if (document.visibilityState === 'visible') void oku();
    };
    document.addEventListener('visibilitychange', don);
    return () => document.removeEventListener('visibilitychange', don);
  }, [oku]);
  const surum = useTabloSurumu(CANLI_TABLOLAR);
  const ilk = useRef(true);
  useEffect(() => {
    if (ilk.current) {
      ilk.current = false;
      return;
    }
    void oku();
  }, [surum]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = window.setTimeout(() => {
      void yukle.egri();
      void yukle.ogrenci();
      void yukle.zayif();
    }, 1200);
    return () => window.clearTimeout(t);
  }, []);

  // Aşama 499: koçun ortak ekranlara verdiği öğrenci listesi (sınıf kimliğiyle); üyeler değişince (özet yenilenince) yeniden
  const uyeImza = ozet ? ozet.ogrenciler.map((o) => o.id).sort().join(',') : '';
  useEffect(() => {
    if (!koc || (!planAcilir && !hedefVerir) || !uyeImza) return;
    let iptal = false;
    koclukUyeListesi(grup.id)
      .then((v) => !iptal && setUyeler(v))
      .catch(() => !iptal && setUyeler(null));
    return () => {
      iptal = true;
    };
  }, [grup.id, koc, planAcilir, hedefVerir, uyeImza]);

  // düzeyler: seçili düzey kalmadıysa en yüksek düzey
  const duzeyler = useMemo(() => (ozet?.duzeyler || []).map((d) => ({ ...d, duzey: duzeyDegeri(d.duzey) })).sort((a, b) => a.duzey - b.duzey), [ozet]);
  const duzey = useMemo(() => {
    if (!duzeyler.length) return null;
    return duzeyler.some((d) => d.duzey === duzeyDeger) ? (duzeyDeger as number) : duzeyler[duzeyler.length - 1].duzey;
  }, [duzeyler, duzeyDeger]);
  const duzeyOzeti = useMemo(() => duzeyler.find((d) => d.duzey === duzey), [duzeyler, duzey]);
  const ogr = useMemo<KoclukOgrenci[]>(() => (ozet ? ozet.ogrenciler.filter((o) => duzey === null || duzeyDegeri(o.duzey) === duzey) : []), [ozet, duzey]);
  const sirali = useMemo(() => tabloSirasi(ogr), [ogr]);
  const sayilar = useMemo(() => ozetSayilari(ogr), [ogr]);
  const dikkat = useMemo(() => dikkatSirasi(ogr), [ogr]);
  const ort = useMemo(() => grupOrtalamasi(duzeyOzeti), [duzeyOzeti]);
  const noktalar = useMemo(() => egriNoktalari(duzeyOzeti, ogr), [duzeyOzeti, ogr]);
  // Aşama 512: yalnız koç (açık grupta) ve not gönderebildiğinde
  const notVerir = koc && !!ek;
  const ds = useMemo(() => (notVerir && ozet?.deneme_acik ? denemeSonrasi(duzeyOzeti, ogr) : null), [notVerir, ozet, duzeyOzeti, ogr]);
  const dsYaz = useCallback(
    (tur: DenemeSonrasiTuru, l: KoclukOgrenci[]) => {
      if (!ds || !l.length) return;
      setNotIlk({ secili: l.map((o) => o.id), ...denemeSonrasiSablonu(tur, ds.sinav.ad) });
      setNotAcik(true);
    },
    [ds],
  );
  const zayiflar = useMemo(() => (duzey === null ? [] : duzeyinZayiflari(ozet, duzey)), [ozet, duzey]);
  const toplam = ozet?.ogrenciler.length ?? grup.uye_sayisi;
  const acik = acikOgrenci ? ozet?.ogrenciler.find((o) => o.id === acikOgrenci) || null : null;
  const siniflar = useMemo(() => (uyeler ? uyeSiniflari(uyeler) : []), [uyeler]);
  const acikUye = acik && uyeler ? uyeler.find((u) => u.id === acik.id) || null : null;
  const planOgrenci = useMemo(() => (planAcilir && acikUye ? uyeOgrencisi(acikUye) : null), [planAcilir, acikUye]); // Aşama 535
  const kocBilgi = useMemo(() => (hedefVerir && acikUye && acikUye.sinif_id ? { ogrenci: uyeOgrencisi(acikUye), siniflar } : null), [hedefVerir, acikUye, siniflar]);

  const cikar = useCallback(
    async (o: KoclukOgrenci) => {
      const tamam = await appConfirm({ title: 'Gruptan çıkarılsın mı?', message: `${o.ad} gruptan çıkarılır; geçmiş deneme sonuçları ve öğrencinin kendi kayıtları silinmez.`, confirmText: 'Çıkar', danger: true });
      if (!tamam) return;
      try {
        await koclukUyeCikar(grup.id, o.id);
        basariBildir('Öğrenci gruptan çıkarıldı');
        void oku();
        onDegisti();
      } catch (e: any) {
        hataBildir('Öğrenci çıkarılamadı', e?.message);
      }
    },
    [grup.id, oku, onDegisti],
  );

  // Aşama 492: grup raporu (PDF / Excel) — ekrandaki özetin aynısı; kütüphaneler yalnız indirince iner
  const [raporBekle, setRaporBekle] = useState(false);
  const rapor = async (tur: 'pdf' | 'excel') => {
    if (!ozet || raporBekle) return;
    setRaporBekle(true);
    try {
      const m = await import('../../../lib/koclukRapor');
      const bugun = trBugun();
      const r = m.raporTablolari(grup, ozet, bugun);
      const ad = m.raporDosyaKoku(grup.ad, bugun);
      if (tur === 'pdf') await m.koclukRaporPdf(r, dataService.getMyKurum().kurumName || '', ad);
      else await m.koclukRaporExcel(r, ad);
    } catch (e: any) {
      hataBildir('Rapor hazırlanamadı', e?.message);
    } finally {
      setRaporBekle(false);
    }
  };

  const fy = farkYonu(ort.fark);
  const FarkIkon = fy === 'yukari' ? ArrowUp : fy === 'asagi' ? ArrowDown : Minus;
  const Ekle = (
    <button type="button" id="kocluk-uye-ekle" onClick={() => setEkle(true)} className="ui-btn ui-btn-sm ui-btn-primary h-8 w-28">
      <UserPlus className="w-3.5 h-3.5" aria-hidden /> Üye ekle
    </button>
  );

  if (plan && planAcilir && uyeler) {
    return (
      <Suspense fallback={<IskeletListe satir={6} />}>
        <KocPlanGorunumu grupAd={grup.ad} uyeler={uyeler} onGeri={() => setPlan(false)} />
      </Suspense>
    );
  }

  return (
    <div className="space-y-4">
      <KoclukGeri onClick={onGeri} id="kocluk-geri">Koçluk grupları</KoclukGeri>
      <PageHeader
        icon={Users}
        tone="brand"
        title={grup.ad}
        description={[duzeylerYazisi(duzeyler.map((d) => d.duzey)), `${toplam} öğrenci`, grup.koc_ad ? `Koç: ${kisaAd(grup.koc_ad)}` : '', grup.arsiv_at ? 'Arşivde' : ''].filter(Boolean).join(' · ')}
        actions={
          <>
            {ozet && ozet.ogrenciler.length > 0 && (
              <MoreMenu
                id="kocluk-rapor"
                label={raporBekle ? 'Hazırlanıyor' : 'Rapor'}
                ariaLabel="Grup raporu"
                sheetTitle="Grup raporu"
                items={[
                  { id: 'kocluk-rapor-pdf', label: 'PDF indir', icon: FileText, title: 'Koç görüşmesi için grup raporu (PDF)', onClick: () => void rapor('pdf') },
                  { id: 'kocluk-rapor-excel', label: 'Excel indir', icon: FileSpreadsheet, title: 'Grup raporu (Excel)', onClick: () => void rapor('excel') },
                ]}
              />
            )}
            {grup.benim && !grup.arsiv_at && ek && ozet && ozet.ogrenciler.length > 0 && (
              <button type="button" id="kocluk-not" onClick={() => { setNotIlk(null); setNotAcik(true); }} onPointerEnter={() => void yukle.not()} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28" title="Grup öğrencilerine not ya da görüşme çağrısı gönder">
                <Send className="w-3.5 h-3.5" aria-hidden /> Not gönder
              </button>
            )}
            {planAcilir && ozet && ozet.ogrenciler.length > 0 && (
              <button type="button" id="kocluk-plan" onClick={() => setPlan(true)} disabled={!uyeler || !uyeler.some((u) => u.sinif_id)} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28" title="Grup öğrencilerine haftalık plan yaz">
                <CalendarDays className="w-3.5 h-3.5" aria-hidden /> Haftalık plan
              </button>
            )}
            {duzenleyebilir && (
            <>
              <button type="button" id="kocluk-duzenle" onClick={onDuzenle} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28">
                <Pencil className="w-3.5 h-3.5" aria-hidden /> Düzenle
              </button>
            </>
            )}
            {(yazar || (ozet && ozet.ogrenciler.length > 0)) && (
              <button type="button" id="kocluk-uyeler" onClick={() => setUyelerAcik(true)} className="ui-btn ui-btn-sm ui-btn-primary h-8 w-28" title={yazar ? 'Öğrenci listesi: ekle, gruptan çıkar' : 'Grubun öğrenci listesi'}>
                <Users className="w-3.5 h-3.5" aria-hidden /> Öğrenciler
              </button>
            )}
          </>
        }
      />

      {hata && !ozet ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !ozet ? (
        <IskeletListe satir={6} />
      ) : ozet.ogrenciler.length === 0 ? (
        <div className="ui-card">
          <EmptyState icon={Users} title="Grupta öğrenci yok" description={yazar ? 'Farklı sınıflardan öğrenci ekleyerek başlayın.' : undefined} action={yazar ? Ekle : undefined} />
        </div>
      ) : (
        <>
          {hata && <YuklemeHatasi mesaj={hata} onTekrar={oku} />}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {duzeyler.length > 1 ? (
              <Segmented<string>
                value={String(duzey)}
                onChange={(v) => setDuzeyDeger(Number(v))}
                items={duzeyler.map((d) => ({ value: String(d.duzey), label: `${duzeyEtiketi(d.duzey)} · ${d.n}`, id: `kocluk-duzey-${d.duzey}` }))}
              />
            ) : (
              <span />
            )}
            <span className="text-xs text-muted">Net karşılaştırması yalnız aynı sınıf düzeyinde yapılır; yalnız yayımlanmış denemeler sayılır.</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
            <Kutu
              e="Grup ortalaması"
              alt={
                ort.fark === null ? (
                  <span>{ort.sinav ? `${ort.sinav.katilan}/${duzeyOzeti?.n ?? 0} öğrenci girdi` : 'Yayımlanmış deneme yok'}</span>
                ) : (
                  <span className={cx('inline-flex items-center gap-1', fy === 'yukari' && 'text-success-fg', fy === 'asagi' && 'text-danger-fg')}>
                    <FarkIkon className="w-3 h-3" aria-hidden />
                    {fy === 'sabit' ? '0,0' : farkYaz(ort.fark)} · önceki denemeye göre
                  </span>
                )
              }
            >
              {netYaz(ort.son)}
              <Kucuk> net</Kucuk>
            </Kutu>
            <Kutu e="Hedefe ulaşan" alt={sayilar.hedefli ? 'son puan ≥ hedef puan' : 'Hedef puan girilmemiş'}>
              {sayilar.hedefli ? sayilar.hedefte : '–'}
              {sayilar.hedefli > 0 && <Kucuk> / {sayilar.hedefli}</Kucuk>}
            </Kutu>
            {ozet.soru_acik ? (
              <Kutu e="Soru çözen" alt="son 14 günde en az bir kayıt">
                {sayilar.soruCozen}
                <Kucuk> / {sayilar.n}</Kucuk>
              </Kutu>
            ) : (
              <Kutu e="Öğrenci" alt="bu düzeyde">
                {sayilar.n}
              </Kutu>
            )}
            <Kutu e="Dikkat" vurgu={sayilar.dikkat > 0} alt={sayilar.ikiVeUstu ? `${sayilar.ikiVeUstu} öğrencide iki ve üstü uyarı` : sayilar.dikkat ? 'tek uyarılı öğrenciler' : 'uyarı yok'}>
              {sayilar.dikkat}
              <Kucuk> öğrenci</Kucuk>
            </Kutu>
          </div>

          {ds && <DenemeSonrasiKarti veri={ds} onYaz={dsYaz} />}

          {ozet.deneme_acik && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-stretch">
              <Panel
                title="Gelişim eğrisi"
                icon={TrendingUp}
                className="lg:col-span-2 min-w-0"
                actions={
                  <Segmented<'grup' | 'ogr'>
                    size="sm"
                    value={ogrCizgi}
                    onChange={setOgrCizgi}
                    items={[
                      { value: 'grup', label: 'Grup', id: 'kocluk-egri-grup' },
                      { value: 'ogr', label: '+ Öğrenciler', id: 'kocluk-egri-ogr' },
                    ]}
                  />
                }
              >
                <Suspense fallback={<IskeletListe satir={4} />}>
                  <GelisimEgrisi noktalar={noktalar} ogrenciler={ogr} ogrenciCizgileri={ogrCizgi === 'ogr'} uye={duzeyOzeti?.n ?? ogr.length} />
                </Suspense>
              </Panel>
              <Panel title="Dikkat gerektirenler" icon={TriangleAlert} tone="warning" className="min-w-0 flex flex-col" bodyClassName="flex flex-col flex-1" actions={<span className="text-xs text-muted tabular-nums">{dikkat.length}</span>}>
                {dikkat.length === 0 ? (
                  <p className="flex-1 grid place-items-center text-xs text-muted text-center py-6">Bu düzeyde uyarı gerektiren öğrenci yok.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {dikkat.slice(0, 4).map((o) => (
                      <li key={o.id}>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setAcikOgrenci(o.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setAcikOgrenci(o.id);
                            }
                          }}
                          data-serbest="Tıklanan satır yüzeyi (öğrenci ayrıntısını açar); düğme ailesi değil"
                          className={cx(
                            'flex items-start gap-2.5 rounded-xl border px-2.5 py-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
                            rozetSeviyesi(o.uyarilar.length) === 2 ? 'border-danger/30 bg-danger-soft/60 hover:bg-danger-soft' : 'border-warning/30 bg-warning-soft/60 hover:bg-warning-soft',
                          )}
                        >
                          <span className="grid place-items-center w-7 h-7 rounded-full bg-surface text-xs font-semibold text-fg-2 shrink-0" aria-hidden>
                            {bas(o.ad)}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold text-fg truncate">
                              {kisaAd(o.ad)} <span className="font-normal text-muted">{o.sinif}</span>
                            </span>
                            <span className="block text-xs text-muted">{o.uyarilar.map(uyariAciklamasi).join(' · ')}</span>
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-auto pt-3 text-xs text-muted" title={ek ? "Ayrıca: öğretmen 'kötü gidiyor' dedi · geçen hafta planın yarısından azı · öz değerlendirme 1–2 · 2 hafta öz değerlendirme yok" : undefined}>
                  {dikkat.length > 4 ? `+${dikkat.length - 4} öğrenci daha tabloda. ` : ''}Kurallar: art arda düşüş · hedef puanın 30 puan altı · 14 gün soru yok · son 3 denemenin 2'sine girmeme{ek ? ' · öğretmen görüşü, plan ve öz değerlendirme' : ''}.
                </p>
              </Panel>
            </div>
          )}

          <Panel title="Öğrenciler" icon={Users} padded={false} actions={<span className="text-xs text-muted tabular-nums">{ogr.length} kişi</span>}>
            <OgrenciTablosu liste={sirali} sifirla={`${grup.id}-${duzey}`} soruAcik={ozet.soru_acik} denemeAcik={ozet.deneme_acik} yazar={yazar} ek={ekHarita} planAcik={!!ek?.plan_acik} onAc={(o) => setAcikOgrenci(o.id)} onCikar={(o) => void cikar(o)} />
          </Panel>

          {ozet.deneme_acik && (
            <Suspense fallback={<IskeletListe satir={3} />}>
              <ZayifKazanimlar liste={zayiflar} uye={duzeyOzeti?.n ?? ogr.length} />
            </Suspense>
          )}
          {ozet.deneme_acik && duzeyOzeti && duzeyOzeti.sinavlar.length > 0 && (
            <p className="text-xs text-muted">
              Son deneme: {duzeyOzeti.sinavlar[duzeyOzeti.sinavlar.length - 1].ad}
              {duzeyOzeti.sinavlar[duzeyOzeti.sinavlar.length - 1].tarih ? ` · ${kisaTarih(duzeyOzeti.sinavlar[duzeyOzeti.sinavlar.length - 1].tarih)}` : ''}.
            </p>
          )}
        </>
      )}

      <Suspense fallback={null}>
        <OgrenciPenceresi acik={!!acik} grupId={grup.id} ogrenciId={acik?.id || null} yazar={yazar && !!ozet?.deneme_acik} koc={kocBilgi} planOgrenci={planOgrenci} ekVar={!!ek} surum={surum} uyariKapatir={yazar} onTamSayfa={onOgrenciTamSayfa && acik ? () => { const id = acik.id; setAcikOgrenci(null); onOgrenciTamSayfa(id); } : null} onKapat={() => setAcikOgrenci(null)} onDegisti={() => void oku()} />
      </Suspense>
      {notAcik && ozet && (
        <Suspense fallback={null}>
          <KocMesajPenceresi
            acik={notAcik}
            grupId={grup.id}
            alicilar={ozet.ogrenciler.map((o) => ({ id: o.id, ad: o.ad, sinif: o.sinif, uyari: o.uyarilar.length }))}
            ilk={notIlk}
            onKapat={() => setNotAcik(false)}
          />
        </Suspense>
      )}
      <UyeListesiPenceresi
        acik={uyelerAcik}
        grupId={grup.id}
        grupAd={grup.ad}
        yazar={yazar}
        onKapat={() => setUyelerAcik(false)}
        onEkle={() => {
          setUyelerAcik(false);
          setEkle(true);
        }}
        onDegisti={() => {
          void oku();
          onDegisti();
        }}
      />
      <UyeEklePenceresi
        acik={ekle}
        grupId={grup.id}
        uyeSayisi={ozet?.ogrenciler.length ?? grup.uye_sayisi}
        onKapat={() => setEkle(false)}
        onEklendi={() => {
          setEkle(false);
          void oku();
          onDegisti();
        }}
      />
    </div>
  );
};
export default GrupSayfasi;
