// ============================================================================
// Aşama 432: Haftam › KONU SONU · REHBERLİĞE ÖNER — aday öğrenciler: konuyla ilgili denemede Kritik / Takviye olanlar
// (karnelerle aynı hesap) ve ders sonu notlarında "zorlandı" işaretlenenler (yalnız öğretmenin kendi şubeleri).
// "Rehberliğe öner" öneri kaydı açar (rehberlik ana sayfasında görünür; etüt yazılınca kendiliğinden kapanır).
// "Kendim etüt ver" etüt formunu öğrenciler seçili açar. Liste uzunsa ilk 8 + "Tümü".
// ============================================================================
import React, { useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import { Panel, cx } from '../../ui/kit';
import { basariBildir } from '../../../lib/bildirim';
import { setQuickFocus } from '../../../lib/quickFocus';
import { dataService } from '../../../services/dataService';
import type { TeacherTabType } from '../../../types';
import type { IlgiSonuc } from '../../../lib/dersPlani/denemeIlgi';
import { haftamOneriGonder, type EtutOnerisi, type HaftamDersNotu, type HaftamPlanSatir } from '../../../services/haftamService';
import { BTN } from './parcalar';

interface Aday {
  id: string;
  ad: string;
  classId: string;
  sinif: string;
  seviye: 'kritik' | 'etut' | null;
  rate: number | null;
  zorlandi: number;
  neden: string;
}

export const RehberligeOner: React.FC<{
  satir: HaftamPlanSatir;
  subeler: Array<{ id: string; ad: string }>;
  sonuc: IlgiSonuc | null;
  notlar: HaftamDersNotu[];
  onerilerim: EtutOnerisi[];
  onNavigate?: (tab: TeacherTabType) => void;
  onGonderildi: () => void;
}> = ({ satir, subeler, sonuc, notlar, onerilerim, onNavigate, onGonderildi }) => {
  const adaylar = useMemo<Aday[]>(() => {
    const sinifAd = new Map(subeler.map((s) => [s.id, s.ad]));
    const ogrAd = new Map(dataService.getStudents().map((s) => [s.id, s.name]));
    const m = new Map<string, Aday>();
    const al = (id: string, classId: string, ad?: string) => {
      let a = m.get(id);
      if (!a) {
        a = { id, ad: ogrAd.get(id) || ad || 'Öğrenci', classId, sinif: sinifAd.get(classId) || '', seviye: null, rate: null, zorlandi: 0, neden: '' };
        m.set(id, a);
      }
      return a;
    };
    for (const o of sonuc?.ogrenciler || []) {
      if (!sinifAd.has(o.classId) || (o.seviye !== 'kritik' && o.seviye !== 'etut')) continue;
      const a = al(o.id, o.classId, o.ad);
      a.seviye = o.seviye;
      a.rate = o.rate;
    }
    for (const n of notlar) {
      if (!sinifAd.has(n.class_id)) continue;
      for (const id of n.zorlananlar) al(id, n.class_id).zorlandi++;
    }
    for (const a of m.values()) {
      const p: string[] = [];
      if (a.seviye) p.push(`${a.seviye === 'kritik' ? 'Kritik' : 'Takviye'} %${a.rate}`);
      if (a.zorlandi) p.push(`derste zorlandı ×${a.zorlandi}`);
      a.neden = p.join(' · ');
    }
    // önce kritik, sonra çok zorlanan, sonra takviye
    return [...m.values()].sort((x, y) => (x.seviye === 'kritik' ? 0 : 1) - (y.seviye === 'kritik' ? 0 : 1) || y.zorlandi - x.zorlandi || (x.rate ?? 100) - (y.rate ?? 100));
  }, [sonuc, notlar, subeler]);
  const durum = useMemo(() => {
    const d = new Map<string, EtutOnerisi['durum']>();
    for (const o of onerilerim) if (!d.has(o.student_id) || o.durum === 'acik') d.set(o.student_id, o.durum);
    return d;
  }, [onerilerim]);
  const [secim, setSecim] = useState<Record<string, boolean>>({});
  const secili = (a: Aday) => (durum.get(a.id) === 'acik' ? false : secim[a.id] ?? (a.seviye === 'kritik' || a.zorlandi >= 2));
  const [tum, setTum] = useState(false);
  const [notu, setNotu] = useState('');
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState('');
  const gorunen = tum ? adaylar : adaylar.slice(0, 8);
  const secilenler = adaylar.filter(secili);
  const etutVerir = dataService.canPlanEtut();

  const oner = async () => {
    setGonderiliyor(true);
    setHata('');
    try {
      const n = await haftamOneriGonder(
        satir.id,
        secilenler.map((a) => ({ student_id: a.id, class_id: a.classId, neden: a.neden })),
        notu.trim()
      );
      basariBildir(n ? `${n} öğrenci rehberliğe önerildi` : 'Seçilenler zaten önerilmiş', n ? 'Rehberlik ana sayfasında görünür; etüt yazılınca kendiliğinden kapanır.' : undefined);
      setSecim({});
      setNotu('');
      onGonderildi();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Öneri gönderilemedi.');
    } finally {
      setGonderiliyor(false);
    }
  };
  const kendim = () => {
    if (!secilenler.length || !onNavigate) return;
    onNavigate('etuts');
    window.scrollTo({ top: 0 });
    setTimeout(() => setQuickFocus('action', 'etut-create-ogrenci', secilenler.map((a) => a.id).join(',')), 0);
  };

  return (
    <Panel
      title="Konu sonu · rehberliğe öner"
      icon={Send}
      tone="info"
      className="border-t-[3px] border-t-info"
      description="Etüt için aday öğrenciler (denemede Kritik / Takviye, derste zorlanan)"
      actions={<span className="text-xs text-muted tabular-nums">{secilenler.length} seçili</span>}
      id="haftam-rehberlige-oner"
    >
      {adaylar.length ? (
        <>
          <ul className="divide-y divide-line">
            {gorunen.map((a) => {
              const d = durum.get(a.id);
              return (
                <li key={a.id} className="grid grid-cols-[auto_minmax(0,10rem)_3rem_minmax(0,1fr)_auto] items-center gap-2.5 py-1.5 text-sm max-sm:grid-cols-[auto_1fr_auto]">
                  <input
                    type="checkbox"
                    aria-label={a.ad}
                    className="accent-[var(--color-brand)]"
                    checked={secili(a)}
                    disabled={d === 'acik'}
                    onChange={() => setSecim((s) => ({ ...s, [a.id]: !secili(a) }))}
                  />
                  <span className="font-medium text-fg truncate">{a.ad}</span>
                  <span className="text-xs text-muted max-sm:hidden">{a.sinif}</span>
                  <span className="text-xs text-muted truncate max-sm:col-span-3 max-sm:pl-6" title={a.neden}>
                    {a.neden}
                  </span>
                  <span className="justify-self-end max-sm:row-start-1 max-sm:col-start-3">
                    {d === 'acik' ? (
                      <span className="ui-chip ui-chip-info">Önerildi</span>
                    ) : d === 'etut_yazildi' ? (
                      <span className="ui-chip ui-chip-success">Etüt yazıldı</span>
                    ) : a.seviye ? (
                      <span className={cx('ui-chip', a.seviye === 'kritik' ? 'ui-chip-danger' : 'ui-chip-warning')}>{a.seviye === 'kritik' ? 'Kritik' : 'Takviye'}</span>
                    ) : (
                      <span className="ui-chip ui-chip-neutral">Zorlandı</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {adaylar.length > 8 && (
            <button type="button" className="ui-link text-xs mt-2" onClick={() => setTum((x) => !x)}>
              {tum ? 'Daha az' : `Tümü (${adaylar.length})`}
            </button>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input className="ui-field h-8 text-xs flex-1 min-w-[12rem]" maxLength={300} value={notu} onChange={(e) => setNotu(e.target.value)} placeholder="Rehberliğe kısa not (isteğe bağlı)" aria-label="Rehberliğe not" />
            {etutVerir && onNavigate && (
              <button type="button" className={cx(BTN, 'ui-btn-secondary w-32')} disabled={!secilenler.length} onClick={kendim}>
                Kendim etüt ver
              </button>
            )}
            <button type="button" className={cx(BTN, 'ui-btn-primary w-32')} disabled={!secilenler.length || gonderiliyor} onClick={() => void oner()}>
              <Send className="w-3.5 h-3.5" />
              Rehberliğe öner
            </button>
          </div>
          {hata && <p className="mt-2 text-xs text-danger-fg">{hata}</p>}
        </>
      ) : (
        <p className="text-sm text-muted">Aday öğrenci yok: ilgili denemede Kritik / Takviye öğrenci ya da ders sonu notunda zorlanan işaretlenmemiş.</p>
      )}
    </Panel>
  );
};

export default RehberligeOner;
