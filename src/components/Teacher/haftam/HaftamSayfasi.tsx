// ============================================================================
// Aşama 430: HAFTAM — öğretmenin haftalık ders planı sayfası (kurum bölümü "haftam", varsayılan kapalı).
//  • Planlarım: idarenin gönderdiği (dersine ve düzeyine) + kendi yüklediği planlar; bu haftanın planında
//    Haftaya başla / Derse başla → ders rehberi ve tam ekran ders.
//  • Plan dağıtımı (idare): toplu yükleme, haftanın eksik dersleri, gönderilen planlar.
//  Kim neyi görür veritabanında hesaplanır (sql/430). Tam senkron: plan, ders ataması ya da ders yoklaması değişince
//  canlı sinyalle kısa beklemeyle bir kez yeniden okunur. Liste özet okur; tam plan karta dokununca iner.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { EmptyState, PageHeader } from '../../ui/kit';
import { altSayfaAdi } from '../../Layout/altSayfalar'; // Aşama 571: alt sayfa adları tek kaynak
import { useHistoryState } from '../../../lib/useHistoryState';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { lazyNamed, useEverTrue } from '../../../lib/lazyLoad';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { dataService } from '../../../services/dataService';
import type { DersPlani } from '../../../lib/dersPlani/okuyucu';
import type { TeacherTabType } from '../../../types';
import { haftamAcilacakOku, haftamBenim, haftamDagitim, haftamPlanGetir, haftamPlanlari, type HaftamBenim, type HaftamDagitim, type HaftamPlanSatir } from '../../../services/haftamService';
import { Planlarim } from './Planlarim';
import './haftam.css';

const PlanRehberi = lazyNamed<React.ComponentProps<typeof import('./PlanRehberi').PlanRehberi>>(() => import('./PlanRehberi'), 'PlanRehberi');
const PlanDagitimi = lazyNamed<React.ComponentProps<typeof import('./PlanDagitimi').PlanDagitimi>>(() => import('./PlanDagitimi'), 'PlanDagitimi');
const PlanYukle = lazyNamed<React.ComponentProps<typeof import('./PlanYukle').PlanYukle>>(() => import('./PlanYukle'), 'PlanYukle');
const TopluYukle = lazyNamed<React.ComponentProps<typeof import('./TopluYukle').TopluYukle>>(() => import('./TopluYukle'), 'TopluYukle');

/** Canlı dinlenen tablolar (modül düzeyinde sabit) */
const CANLI_TABLOLAR = ['haftalik_ders_plani', 'sinif_ders_ogretmen', 'ders_yoklama_oturum', 'haftam_ders_notu', 'haftam_ek', 'etut_onerisi'] as const; // 431: notlar · 432: öneriler

/** onNavigate (Aşama 432): "Kendim etüt ver" Etütler sayfasına geçer */
export const HaftamSayfasi: React.FC<{ onNavigate?: (tab: TeacherTabType) => void }> = ({ onNavigate }) => {
  const surum = useTabloSurumu(CANLI_TABLOLAR);
  const idare = dataService.isKurumAdmin();
  const benimAuth = dataService.getCurrentTeacher()?.auth_user_id || '';
  const [benim, setBenim] = useState<HaftamBenim | null>(null);
  const [dagitim, setDagitim] = useState<HaftamDagitim | null>(null);
  const [planlar, setPlanlar] = useState<HaftamPlanSatir[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sekme] = useHistoryState<'planlarim' | 'dagitim' | null>('haftam.sekme', null); // Aşama 448: sol menüden seçilir
  const [acik, setAcik] = useState<{ id: string; derste: boolean } | null>(null);
  const [yukle, setYukle] = useState(false);
  const [toplu, setToplu] = useState(false);
  const yukleVar = useEverTrue(yukle);
  const topluVar = useEverTrue(toplu);

  const oku = useCallback(async () => {
    try {
      const [b, d, p] = await Promise.all([haftamBenim(), idare ? haftamDagitim() : Promise.resolve(null), haftamPlanlari()]);
      setBenim(b);
      setDagitim(d);
      setPlanlar(p);
      setHata(null);
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Haftam okunamadı.');
    }
  }, [idare]);
  useEffect(() => {
    void oku();
  }, [oku, surum]);

  // öğretmenin kendi dersleri (idare de ders veriyorsa yalnız kendi dersleri "Planlarım"da)
  const benimPlanlar = useMemo(() => {
    if (!planlar || !benim) return [];
    const anahtar = new Set(benim.dersler.map((d) => `${d.anahtar}|${d.duzey}`));
    return planlar.filter((k) => (k.kaynak === 'kisisel' ? k.yukleyen === benimAuth : anahtar.has(`${k.ders_anahtar}|${k.sinif_duzeyi}`)));
  }, [planlar, benim, benimAuth]);
  const dersVeriyor = !!benim?.dersler.length;
  const gorunenSekme = sekme || (idare && !dersVeriyor ? 'dagitim' : 'planlarim');

  // açılan planın tamamı (yalnız açılınca; plan değişirse yeniden)
  const [planVeri, setPlanVeri] = useState<{ id: string; surum: string; plan: DersPlani } | null>(null);
  const [planHata, setPlanHata] = useState<string | null>(null);
  const acikSatir = acik ? planlar?.find((k) => k.id === acik.id) || null : null;
  const istek = useRef(0);
  useEffect(() => {
    if (!acikSatir) return;
    if (planVeri && planVeri.id === acikSatir.id && planVeri.surum === acikSatir.updated_at) return;
    const no = ++istek.current;
    setPlanHata(null);
    haftamPlanGetir(acikSatir.id)
      .then((plan) => no === istek.current && setPlanVeri({ id: acikSatir.id, surum: acikSatir.updated_at, plan }))
      .catch((e) => no === istek.current && setPlanHata(e instanceof Error ? e.message : 'Plan okunamadı.'));
  }, [acikSatir, planVeri]);
  // plan kaldırıldıysa ya da artık açık değilse listeye dön
  useEffect(() => {
    if (acik && planlar && !planlar.some((k) => k.id === acik.id)) setAcik(null);
  }, [acik, planlar]);
  // Aşama 431: ana sayfadaki "Haftaya başla" ile gelindiyse o plan açılır (tek seferlik)
  const ilkAcilis = useRef(true);
  useEffect(() => {
    if (!planlar || !ilkAcilis.current) return;
    ilkAcilis.current = false;
    const id = haftamAcilacakOku();
    if (id && planlar.some((k) => k.id === id)) setAcik({ id, derste: false });
  }, [planlar]);
  const ac = (id: string, derste = false) => {
    setAcik({ id, derste });
    window.scrollTo({ top: 0 });
  };

  // Aşama 605: hata ve "açık değil" hâlleri de sayfa başlığıyla ve ne yapılacağını söyleyen ortak boş/hata kutusuyla
  const ustBaslik = <PageHeader icon={CalendarCheck} title="Haftam" description="Haftalık ders planınız: ders ders, adım adım" />;
  if (hata)
    return (
      <div className="space-y-4" id="haftam">
        {ustBaslik}
        <YuklemeHatasi mesaj={hata} onTekrar={() => void oku()} />
      </div>
    );
  if (!planlar || (!benim && !dagitim)) {
    if (planlar && !benim && !dagitim)
      return (
        <div className="space-y-4" id="haftam">
          {ustBaslik}
          <div className="bg-surface border border-line rounded-2xl">
            <EmptyState
              icon={CalendarCheck}
              title="Haftam bu hesapta henüz açık değil"
              description="Ders programında size ders atanınca ya da idare Haftam dağıtımı yapınca planlarınız burada görünür."
              action={
                <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary w-28" onClick={() => void oku()}>
                  Yeniden dene
                </button>
              }
            />
          </div>
        </div>
      );
    return <Yukleniyor sayfa metin="Haftam yükleniyor…" />;
  }

  if (acikSatir) {
    return planVeri?.id === acikSatir.id ? (
      <PlanRehberi satir={acikSatir} plan={planVeri.plan} benim={benim} surum={surum} ilkDerste={acik?.derste} onGeri={() => setAcik(null)} onNavigate={onNavigate} />
    ) : planHata ? (
      <YuklemeHatasi mesaj={planHata} onTekrar={() => setPlanVeri(null)} />
    ) : (
      <Yukleniyor sayfa metin="Plan açılıyor…" />
    );
  }

  return (
    <div className="space-y-4" id="haftam">
      <PageHeader
        icon={CalendarCheck}
        ust={idare ? 'Haftam' : undefined}
        title={(idare && altSayfaAdi('haftam', gorunenSekme)) || 'Haftam'}
        description={gorunenSekme === 'dagitim' ? 'Haftalık ders planlarını öğretmenlere dağıtın' : 'Haftalık ders planınız: ders ders, adım adım'}
      />
      {gorunenSekme === 'dagitim' && dagitim ? (
        <PlanDagitimi dagitim={dagitim} planlar={planlar} onToplu={() => setToplu(true)} onAc={(id) => ac(id)} onDegisti={() => void oku()} />
      ) : benim ? (
        <Planlarim planlar={benimPlanlar} benim={benim} surum={surum} onAc={ac} onYukle={dersVeriyor ? () => setYukle(true) : null} />
      ) : null}

      {yukleVar && yukle && benim && <PlanYukle benim={benim} onClose={() => setYukle(false)} onKaydedildi={() => { setYukle(false); void oku(); }} />}
      {topluVar && toplu && dagitim && <TopluYukle dagitim={dagitim} mevcut={planlar} onClose={() => setToplu(false)} onGonderildi={() => void oku()} />}
    </div>
  );
};

export default HaftamSayfasi;
