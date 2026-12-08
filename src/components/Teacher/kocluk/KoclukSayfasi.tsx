// ============================================================================
// Aşama 490: KİŞİLER › KOÇLUK GRUPLARI. Farklı sınıflardan öğrenciler tek grupta toplanır; YALNIZ akademik başarı izlenir
// (deneme sonuçları, soru çözümü). Yoklama, ders, etüt ve ders programı yoktur; yeni veri toplanmaz, var olanlar okunur.
// Kim hangi grubu görür veritabanında hesaplanır (koç kendi grubunu; müdür, kurum yön. ve rehberlik hepsini).
// Senkron: sayfa açılınca, sekmeye dönünce, deneme sonucu değişince (canlı tablo sinyali) ve her değişiklikten sonra okunur.
// ============================================================================
import React, { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, Users } from 'lucide-react';
import { EmptyState, PageHeader, Segmented } from '../../ui/kit';
import { IskeletListe, YuklemeHatasi } from '../../ui/Durum';
import { lazyNamed } from '../../../lib/lazyLoad';
import { useHistoryState } from '../../../lib/useHistoryState';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { dataService } from '../../../services/dataService';
import { koclukGruplari } from '../../../services/koclukService';
import { aciklar, arsivler, filtreleGruplar, uyeOgrencisi, uyeSiniflari, type KoclukGrup, type KoclukUye } from '../../../lib/kocluk';
import { koclukGrupEki, koclukUyeListesi } from '../../../services/koclukService';
import { GrupKarti } from './GrupKarti';
import { OgrenciSecici } from './OgrenciSecici';
import type { DosyaSekme } from './OgrenciDosyasi'; // Aşama 636

const yukle = {
  sayfa: () => import('./GrupSayfasi'),
  pencere: () => import('./GrupPenceresi'),
  ogrenci: () => import('./OgrenciPenceresi'),
};
const GrupSayfasi = lazyNamed<React.ComponentProps<typeof import('./GrupSayfasi').default>>(yukle.sayfa, 'default');
const GrupPenceresi = lazyNamed<React.ComponentProps<typeof import('./GrupPenceresi').default>>(yukle.pencere, 'default');
const OgrenciPenceresi = lazyNamed<React.ComponentProps<typeof import('./OgrenciPenceresi').default>>(yukle.ogrenci, 'default'); // Aşama 534

const CANLI_TABLOLAR = ['deneme_results', 'deneme_exams'] as const; // modül düzeyinde sabit
type Filtre = 'acik' | 'arsiv';

export const KoclukSayfasi: React.FC = () => {
  const hepsiniOkur = dataService.koclukHepsiniOkur();
  const [liste, setListe] = useState<KoclukGrup[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [filtre, setFiltre] = useHistoryState<Filtre>('kocluk.filtre', 'acik');
  const [seciliId, setSeciliId] = useHistoryState<string | null>('kocluk.grup', null); // Aşama 52: geri tuşu gruptan listeye döner
  // Aşama 534: öğrencinin TAM SAYFA dosyası (geri tuşu bir önceki ekrana döner: liste ya da grup)
  const [ogrSec, setOgrSec] = useHistoryState<{ g: string; o: string; s?: DosyaSekme } | null>('kocluk.ogrenci', null); // Aşama 636: s = bildirimden açılan sekme
  const [q, setQ] = useState('');
  const bekleyenQ = useDeferredValue(q);
  const [pencere, setPencere] = useState<{ acik: boolean; grup: KoclukGrup | null }>({ acik: false, grup: null });
  const istek = useRef(0);

  const oku = useCallback(async () => {
    const no = ++istek.current;
    try {
      const l = await koclukGruplari();
      if (no !== istek.current) return;
      setListe(l);
      setHata(null);
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Koçluk grupları okunamadı.');
    }
  }, []);
  useEffect(() => {
    void oku();
  }, [oku]);
  // sekmeye dönünce güncel sayılar (tam senkron)
  useEffect(() => {
    const don = () => {
      if (document.visibilityState === 'visible') void oku();
    };
    document.addEventListener('visibilitychange', don);
    return () => document.removeEventListener('visibilitychange', don);
  }, [oku]);
  // yeni deneme sonucu yüklenince sayılar yenilenir (ilk çizimde değil)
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
      void yukle.sayfa();
      void yukle.pencere();
      void yukle.ogrenci();
    }, 1200);
    return () => window.clearTimeout(t);
  }, []);

  const acikGruplar = useMemo(() => aciklar(liste || []), [liste]);
  const arsivGruplar = useMemo(() => arsivler(liste || []), [liste]);
  const gorunen = useMemo(() => filtreleGruplar(filtre === 'acik' ? acikGruplar : arsivGruplar, bekleyenQ), [filtre, acikGruplar, arsivGruplar, bekleyenQ]);
  const secili = useMemo(() => (seciliId ? (liste || []).find((g) => g.id === seciliId) || null : null), [liste, seciliId]);
  const duzenleyebilir = (g: KoclukGrup) => g.benim || hepsiniOkur;

  const ac = useCallback((id: string) => setSeciliId(id), [setSeciliId]);
  // Aşama 541: silinen grup listeden kalkar; grup sayfasındaysak listeye dönülür
  const silindi = (id: string) => {
    setPencere({ acik: false, grup: null });
    if (seciliId === id) setSeciliId(null);
    setListe((l) => (l ? l.filter((g) => g.id !== id) : l));
    void oku();
  };
  const kaydedildi = (id: string, yeni: boolean) => {
    setPencere({ acik: false, grup: null });
    void oku();
    if (yeni && id) {
      setFiltre('acik');
      setSeciliId(id);
    }
  };

  // Aşama 534: öğrenci tam sayfası
  if (ogrSec && liste) {
    const g = liste.find((x) => x.id === ogrSec.g) || null;
    if (!g) {
      setTimeout(() => setOgrSec(null), 0);
      return <IskeletListe satir={3} />;
    }
    return (
      <Suspense fallback={<IskeletListe satir={6} />}>
        <OgrenciTamSayfa grup={g} ogrenciId={ogrSec.o} ilkSekme={ogrSec.s} yazar={duzenleyebilir(g) && !g.arsiv_at} geri={seciliId ? g.ad : 'Koçluk grupları'} onGeri={() => setOgrSec(null)} onDegisti={() => void oku()} />
      </Suspense>
    );
  }

  // Grup sayfası
  if (seciliId && liste) {
    if (!secili) {
      // silinmiş / artık görülmeyen grup: listeye dön
      setTimeout(() => setSeciliId(null), 0);
      return <IskeletListe satir={3} />;
    }
    return (
      <>
        <Suspense fallback={<IskeletListe satir={6} />}>
          <GrupSayfasi grup={secili} duzenleyebilir={duzenleyebilir(secili)} onGeri={() => setSeciliId(null)} onDuzenle={() => setPencere({ acik: true, grup: secili })} onDegisti={() => void oku()} onOgrenciTamSayfa={(o) => setOgrSec({ g: secili.id, o })} />
        </Suspense>
        <Suspense fallback={null}>
          <GrupPenceresi acik={pencere.acik} grup={pencere.grup} kocSecebilir={hepsiniOkur} onKapat={() => setPencere({ acik: false, grup: null })} onKaydedildi={kaydedildi} onSilindi={silindi} />
        </Suspense>
      </>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Users}
        tone="brand"
        ust="Kişiler"
        title="Koçluk grupları"
        description="Yalnız akademik başarı izlenir: deneme sonuçları ve soru çözümü."
        actions={
          <>
            {acikGruplar.length > 0 && <OgrenciSecici gruplar={acikGruplar} onSec={(o) => setOgrSec({ g: o.gruplar[0].id, o: o.id })} />}
            <button type="button" id="kocluk-yeni-btn" className="ui-btn ui-btn-sm ui-btn-primary w-32" onClick={() => setPencere({ acik: true, grup: null })}>
              <Plus className="w-3.5 h-3.5" aria-hidden /> Yeni grup
            </button>
          </>
        }
      />

      {hata && !liste ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !liste ? (
        <IskeletListe satir={4} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented<Filtre>
              value={filtre}
              onChange={setFiltre}
              items={[
                { value: 'acik', label: `Açık · ${acikGruplar.length}`, id: 'kocluk-filtre-acik' },
                { value: 'arsiv', label: `Arşiv · ${arsivGruplar.length}`, id: 'kocluk-filtre-arsiv' },
              ]}
            />
            {liste.length > 6 && (
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
                <input id="kocluk-ara" className="ui-input pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Grup ya da koç ara" aria-label="Grup ara" autoComplete="off" name="grup-ara" />
              </div>
            )}
          </div>
          {hata && <YuklemeHatasi mesaj={hata} onTekrar={oku} />}
          {gorunen.length === 0 ? (
            <div className="ui-card">
              <EmptyState
                icon={Users}
                title={bekleyenQ ? 'Aramaya uyan grup yok' : filtre === 'arsiv' ? 'Arşivde grup yok' : 'Henüz koçluk grubu yok'}
                description={bekleyenQ || filtre === 'arsiv' ? undefined : 'Farklı sınıflardan öğrencileri tek grupta toplayıp deneme ve soru çözümlerini birlikte izleyin.'}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch">
              {gorunen.map((g) => (
                <GrupKarti key={g.id} grup={g} kocGoster={hepsiniOkur && !g.benim} onAc={ac} />
              ))}
            </div>
          )}
          <p className="text-xs text-muted">Net karşılaştırmaları yalnız aynı sınıf düzeyinde yapılır.</p>
        </>
      )}

      <Suspense fallback={null}>
        <GrupPenceresi acik={pencere.acik} grup={pencere.grup} kocSecebilir={hepsiniOkur} onKapat={() => setPencere({ acik: false, grup: null })} onKaydedildi={kaydedildi} onSilindi={silindi} />
      </Suspense>
    </div>
  );
};

// Aşama 534: tam sayfa öğrenci dosyası. Grup sayfasındaki pencereyle aynı içerik (OgrenciPenceresi tamSayfa);
// soru hedefi bölümü için grubun üye kaydı, Koçluk sekmesi için grup eki (sql/504) okunur.
const OgrenciTamSayfa: React.FC<{ grup: KoclukGrup; ogrenciId: string; ilkSekme?: DosyaSekme; yazar: boolean; geri: string; onGeri: () => void; onDegisti: () => void }> = ({ grup, ogrenciId, ilkSekme, yazar, geri, onGeri, onDegisti }) => {
  const [uyeler, setUyeler] = useState<KoclukUye[] | null>(null);
  const [ekVar, setEkVar] = useState(false);
  useEffect(() => {
    let iptal = false;
    koclukUyeListesi(grup.id).then((v) => !iptal && setUyeler(v)).catch(() => !iptal && setUyeler(null));
    koclukGrupEki(grup.id).then((e) => !iptal && setEkVar(!!e)).catch(() => !iptal && setEkVar(false));
    return () => {
      iptal = true;
    };
  }, [grup.id]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [ogrenciId]);
  // grubun sahibi koç (açık grupta) soru hedefi verir; GrupSayfasi ile aynı kural
  const hedefVerir = grup.benim && !grup.arsiv_at && dataService.canUseTab('question_tracking') && (dataService.roleCanTeach() || dataService.sectionExplicitAllow('question_tracking'));
  const uye = uyeler?.find((x) => x.id === ogrenciId) || null;
  const koc = useMemo(() => (hedefVerir && uye && uye.sinif_id && uyeler ? { ogrenci: uyeOgrencisi(uye), siniflar: uyeSiniflari(uyeler) } : null), [hedefVerir, uye, uyeler]);
  // Aşama 535: kazanım önerilerini plana aktarma (grubun koçu, plan yazma yetkisiyle; GrupSayfasi planAcilir ile aynı)
  const planAcilir = grup.benim && !grup.arsiv_at && dataService.canEditPlans();
  const planOgrenci = useMemo(() => (planAcilir && uye ? uyeOgrencisi(uye) : null), [planAcilir, uye]);
  return (
    <OgrenciPenceresi acik grupId={grup.id} ogrenciId={ogrenciId} ilkSekme={ilkSekme} yazar={yazar} koc={koc} planOgrenci={planOgrenci} ekVar={ekVar} uyariKapatir={yazar} tamSayfa={{ geri, grupAd: grup.ad }} onKapat={onGeri} onDegisti={onDegisti} />
  );
};

export default KoclukSayfasi;
