// ============================================================================
// Aşama 481: Haftam › Derste SINIF ARAÇLARI (tahta görünümünün altında): etkinlik sayacı, birini seç (düşünme süresi + rastgele,
// herkes sıra gelene kadar tekrar çağrılmaz), el sayısı (A–D), gruplar. Hepsi tarayıcıda çalışır; hiçbir şey kaydedilmez ve sunucuya gitmez.
// Öğrenci tahtada yalnız kısa adla ("Ayşe D.") görünür; başarı, puan, uyarı yoktur. Süre dolunca hafif bir "bip" (kapatılabilir).
// ============================================================================
import React, { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, RotateCcw, Shuffle, Timer, Users, Volume2, VolumeX } from 'lucide-react';
import { Segmented, cx } from '../../ui/kit';
import { gruplaBol, kisaAd, rastgeleSec, yuzdeler } from '../../../lib/dersPlani/sinifAraclari';
import { BTN } from './parcalar';

type Arac = 'sayac' | 'sec' | 'el' | 'grup';
export interface AracOgrenci {
  id: string;
  ad: string;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Kısa, yumuşak üç "bip" (Web Audio; dosya yok) */
function bip() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    [0, 0.28, 0.56].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.25);
    });
    window.setTimeout(() => void ctx.close().catch(() => undefined), 1200);
  } catch {
    /* ses yoksa sessiz */
  }
}

const SesAnahtar = 'haftam.aracSes';
const sesOku = () => {
  try {
    return window.localStorage.getItem(SesAnahtar) !== '0';
  } catch {
    return true;
  }
};

const Sayac: React.FC = () => {
  const [sure, setSure] = useState(5 * 60000);
  const [bitis, setBitis] = useState<number | null>(null); // akarken bitiş anı
  const [kalan, setKalan] = useState(5 * 60000); // durdurulmuşken kalan
  const [, tik] = useState(0);
  const [ses, setSes] = useState(sesOku);
  const calindi = useRef(false);
  useEffect(() => {
    if (bitis == null) return;
    const t = window.setInterval(() => tik((x) => x + 1), 250);
    return () => window.clearInterval(t);
  }, [bitis]);
  const simdiKalan = bitis != null ? Math.max(0, bitis - Date.now()) : kalan;
  const doldu = bitis != null && simdiKalan <= 0;
  useEffect(() => {
    if (doldu && !calindi.current) {
      calindi.current = true;
      if (ses) bip();
      setKalan(0);
      setBitis(null);
    }
  }, [doldu, ses]);
  const sec = (dk: number) => {
    calindi.current = false;
    setBitis(null);
    setSure(dk * 60000);
    setKalan(dk * 60000);
  };
  const calisiyor = bitis != null && !doldu;
  const bitti = !calisiyor && kalan <= 0;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {[1, 3, 5, 10].map((dk) => (
          <button key={dk} type="button" className="ui-secim" aria-pressed={sure === dk * 60000} onClick={() => sec(dk)}>
            {dk} dk
          </button>
        ))}
        <button
          type="button"
          className="ui-btn-mini ml-auto"
          aria-label={ses ? 'Sesi kapat' : 'Sesi aç'}
          title={ses ? 'Süre dolunca bip: açık' : 'Süre dolunca bip: kapalı'}
          onClick={() => {
            const y = !ses;
            setSes(y);
            try {
              window.localStorage.setItem(SesAnahtar, y ? '1' : '0');
            } catch {
              /* önemsiz */
            }
          }}
        >
          {ses ? <Volume2 /> : <VolumeX />}
        </button>
      </div>
      <div className={cx('text-center text-6xl sm:text-8xl font-bold tabular-nums tracking-tight', bitti ? 'text-danger-fg' : simdiKalan < 30000 && calisiyor ? 'text-warning-fg' : 'text-fg')} aria-live="off">
        {mmss(simdiKalan)}
      </div>
      {bitti && <p className="text-center text-base font-semibold text-danger-fg">Süre doldu</p>}
      <div className="flex justify-center gap-2">
        <button
          type="button"
          className={cx(BTN, 'ui-btn-primary w-28')}
          onClick={() => {
            if (calisiyor) {
              setKalan(Math.max(0, (bitis as number) - Date.now()));
              setBitis(null);
            } else {
              calindi.current = false;
              const k = kalan > 0 ? kalan : sure;
              setKalan(k);
              setBitis(Date.now() + k);
            }
          }}
        >
          {calisiyor ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {calisiyor ? 'Duraklat' : kalan > 0 && kalan < sure ? 'Devam' : 'Başlat'}
        </button>
        <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={() => sec(sure / 60000)}>
          <RotateCcw className="w-3.5 h-3.5" />
          Sıfırla
        </button>
      </div>
    </div>
  );
};

const BirisiniSec: React.FC<{ ogrenciler: AracOgrenci[] }> = ({ ogrenciler }) => {
  const [havuz, setHavuz] = useState<AracOgrenci[]>(ogrenciler);
  const [secilen, setSecilen] = useState<AracOgrenci | null>(null);
  const [dusun, setDusun] = useState<number | null>(null); // düşünme süresinden kalan saniye
  const havuzRef = useRef(havuz);
  havuzRef.current = havuz;
  useEffect(() => {
    setHavuz(ogrenciler);
    setSecilen(null);
    setDusun(null);
  }, [ogrenciler]);
  const cek = () => {
    const r = rastgeleSec(havuzRef.current);
    setSecilen(r.secilen);
    setHavuz(r.kalan);
    setDusun(null);
  };
  useEffect(() => {
    if (dusun == null) return;
    if (dusun <= 0) {
      cek();
      return;
    }
    const t = window.setTimeout(() => setDusun((x) => (x == null ? x : x - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [dusun]);
  if (!ogrenciler.length) return <p className="text-sm text-muted text-center py-4">Bu şubenin öğrenci listesi görünmüyor.</p>;
  return (
    <div className="space-y-3">
      <div className="min-h-[7rem] grid place-items-center text-center">
        {dusun != null ? (
          <div>
            <div className="text-6xl sm:text-8xl font-bold tabular-nums text-brand-fg">{dusun}</div>
            <p className="text-sm text-muted">Herkes düşünsün…</p>
          </div>
        ) : secilen ? (
          <p className="text-5xl sm:text-7xl font-bold tracking-tight text-fg" title={secilen.ad}>
            {kisaAd(secilen.ad)}
          </p>
        ) : (
          <p className="text-sm text-muted">{havuz.length ? 'Soruyu sorun, düşünme süresini başlatın.' : 'Herkes çağrıldı. Havuzu yenileyin.'}</p>
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={cx(BTN, 'ui-btn-primary w-32')} disabled={!havuz.length || dusun != null} onClick={() => setDusun(5)}>
          <Timer className="w-3.5 h-3.5" />5 sn düşün
        </button>
        <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} disabled={!havuz.length || dusun != null} onClick={cek}>
          <Shuffle className="w-3.5 h-3.5" />
          Hemen seç
        </button>
        <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={() => { setHavuz(ogrenciler); setSecilen(null); setDusun(null); }}>
          <RotateCcw className="w-3.5 h-3.5" />
          Yenile
        </button>
      </div>
      <p className="text-center text-2xs text-muted">Sırası gelmeyen {havuz.length} öğrenci kaldı · aynı kişi herkes çağrılmadan tekrar seçilmez</p>
    </div>
  );
};

const SECENEK = ['A', 'B', 'C', 'D'];
const ElSayisi: React.FC = () => {
  const [say, setSay] = useState<number[]>([0, 0, 0, 0]);
  const yuz = yuzdeler(say);
  const en = Math.max(1, ...say);
  const topla = (i: number, d: number) => setSay((s) => s.map((n, k) => (k === i ? Math.max(0, n + d) : n)));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-2 sm:gap-4 items-end">
        {SECENEK.map((h, i) => (
          <div key={h} className="flex flex-col items-center gap-1.5">
            <div className="text-3xl sm:text-5xl font-bold tabular-nums text-fg">{say[i]}</div>
            <div className="w-full h-24 sm:h-32 flex items-end rounded-xl bg-surface-2 overflow-hidden" aria-hidden="true">
              <div className="w-full rounded-xl bg-brand transition-[height] duration-300" style={{ height: `${(say[i] / en) * 100}%` }} />
            </div>
            <div className="text-lg font-bold text-fg">
              {h} <span className="text-xs font-medium text-muted tabular-nums">%{yuz[i]}</span>
            </div>
            <div className="flex gap-1.5">
              <button type="button" className={cx(BTN, 'ui-btn-secondary w-12')} aria-label={`${h} bir azalt`} onClick={() => topla(i, -1)}>
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button type="button" className={cx(BTN, 'ui-btn-primary w-12')} aria-label={`${h} bir artır`} onClick={() => topla(i, 1)}>
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-center gap-3 text-xs text-muted">
        <span className="tabular-nums">Toplam {say.reduce((a, b) => a + b, 0)} el</span>
        <button type="button" className="ui-link inline-flex items-center gap-1" onClick={() => setSay([0, 0, 0, 0])}>
          <RotateCcw className="w-3 h-3" />
          Sıfırla
        </button>
      </div>
    </div>
  );
};

const Gruplar: React.FC<{ ogrenciler: AracOgrenci[] }> = ({ ogrenciler }) => {
  const [boyut, setBoyut] = useState(3);
  const [gruplar, setGruplar] = useState<AracOgrenci[][]>([]);
  useEffect(() => setGruplar([]), [ogrenciler]);
  if (!ogrenciler.length) return <p className="text-sm text-muted text-center py-4">Bu şubenin öğrenci listesi görünmüyor.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {[2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className="ui-secim" aria-pressed={boyut === n} onClick={() => { setBoyut(n); setGruplar([]); }}>
            {n} kişilik
          </button>
        ))}
        <button type="button" className={cx(BTN, 'ui-btn-primary w-28')} onClick={() => setGruplar(gruplaBol(ogrenciler, boyut))}>
          <Shuffle className="w-3.5 h-3.5" />
          {gruplar.length ? 'Karıştır' : 'Grupla'}
        </button>
      </div>
      {gruplar.length > 0 && (
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {gruplar.map((g, i) => (
            <li key={i} className="rounded-xl border border-line bg-surface px-3 py-2">
              <div className="ui-eyebrow">Grup {i + 1}</div>
              <div className="mt-1 text-lg sm:text-xl font-semibold text-fg leading-snug">
                {g.map((o) => (
                  <span key={o.id} className="block truncate" title={o.ad}>
                    {kisaAd(o.ad)}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

export const SinifAraclari: React.FC<{ ogrenciler: AracOgrenci[] }> = ({ ogrenciler }) => {
  const [arac, setArac] = useState<Arac>('sayac');
  return (
    <section className="mt-4 rounded-2xl border border-line bg-surface p-3 sm:p-4" aria-label="Sınıf araçları">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="ui-eyebrow inline-flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5" />
          Sınıf araçları
        </div>
        <Segmented
          size="sm"
          value={arac}
          onChange={setArac}
          items={[
            { value: 'sayac', label: 'Sayaç' },
            { value: 'sec', label: 'Birini seç' },
            { value: 'el', label: 'El sayısı' },
            { value: 'grup', label: 'Gruplar' },
          ]}
        />
      </div>
      {arac === 'sayac' && <Sayac />}
      {arac === 'sec' && <BirisiniSec ogrenciler={ogrenciler} />}
      {arac === 'el' && <ElSayisi />}
      {arac === 'grup' && <Gruplar ogrenciler={ogrenciler} />}
    </section>
  );
};

export default SinifAraclari;
