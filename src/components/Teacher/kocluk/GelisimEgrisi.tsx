// Aşama 491: Koçluk grubu › gelişim eğrisi. Seçili düzeyin yayımlanmış denemelerinde grup ortalaması (kesikli çizgi),
// girenlerin en düşük–en yüksek bandı. Çubuğun üstüne gelince / dokununca o denemenin okuması yazıyla görünür (aria-live).
// Aşama 531: ÖĞRENCİ ÇİZGİLERİ okunur: her öğrenci kendi renginde (12 renk) ve çizginin SONUNDA adıyla; adlar üst üste
//   binmez (dikey ayrılır); çizgiye gelince / dokununca o öğrenci öne çıkar, ötekiler soluklaşır; altta öğrenci düğmeleri
//   (renk noktalı) ile çizgi açılıp kapanır. 12'den çok öğrencide çizgiler başta soluk gridir, görmek istenenler seçilir.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cx } from '../../ui/kit';
import { classCtrlCls } from '../ogrenciler/ortak';
import { kisaAd, kisaTarih, netYaz, type EgriNoktasi, type KoclukOgrenci } from '../../../lib/kocluk';

// çizim kutunun gerçek genişliğinde yapılır: telefonda yazılar küçülmez
const H = 240;
const SOL = 34;
const SAG = 12;
const SAG_ETIKET = 126; // çizgi sonundaki adlar için sağ pay
const UST = 14;
const ALT = 28;
const ETIKET_ARA = 12.5; // alt alta iki adın en az dikey uzaklığı
const ETIKET_GEN = 480; // bundan dar ekranda ad çizgi sonuna değil düğmelere yazılır
const EN_COK_RENK = 12;
const COK_OGRENCI = 12; // bundan çok öğrencide çizgiler başta seçilmez

/** İki yüzeyde (açık / koyu) okunan 12 ayrık renk; sıra: birbirine en uzak tonlar önce */
// Aşama 618: seri renkleri index.css'te açık/koyu çift (--seri-1…12); koyu temada parlak tonlar, açıkta beyaz üstünde 3:1+
export const OGRENCI_RENKLERI = Array.from({ length: 12 }, (_, i) => `var(--seri-${i + 1})`);

/** Alt alta gelen adları ayırır: en az `ara` aralık; kutunun dışına taşmaz. Girdi {id, y}, çıktı id → y. */
export function etiketYerleri(girdi: Array<{ id: string; y: number }>, ara: number, ust: number, alt: number): Map<string, number> {
  const l = [...girdi].sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
  const y = l.map((e) => Math.min(Math.max(e.y, ust), alt));
  for (let i = 1; i < y.length; i++) if (y[i] - y[i - 1] < ara) y[i] = y[i - 1] + ara;
  for (let i = y.length - 1; i >= 0; i--) {
    const sinir = i === y.length - 1 ? alt : y[i + 1] - ara;
    if (y[i] > sinir) y[i] = sinir;
  }
  return new Map(l.map((e, i) => [e.id, y[i]]));
}

/** Çizginin son dolu noktası (deneme sırası, net); hiç yoksa null */
export function sonNokta(net: Array<number | null>): { i: number; v: number } | null {
  for (let i = net.length - 1; i >= 0; i--) {
    const v = net[i];
    if (typeof v === 'number' && Number.isFinite(v)) return { i, v };
  }
  return null;
}

const kes = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const GelisimEgrisi: React.FC<{ noktalar: EgriNoktasi[]; ogrenciler: KoclukOgrenci[]; ogrenciCizgileri: boolean; uye: number }> = ({ noktalar, ogrenciler, ogrenciCizgileri, uye }) => {
  const [secili, setSecili] = useState<number | null>(null);
  const [vurgu, setVurgu] = useState<string | null>(null); // öne çıkan öğrenci
  const [renk, setRenk] = useState<Record<string, number>>({}); // seçili öğrenci → renk sırası (açıp kapatınca renk değişmez)
  const [ara, setAra] = useState('');
  const ilk = useRef(true);
  const kutu = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = kutu.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([g]) => {
      const w = Math.round(g.contentRect.width);
      if (w > 0) setW((o) => (Math.abs(o - w) > 4 ? w : o));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const son = noktalar.length - 1;
  const aktif = secili ?? son;

  // alfabetik liste (düğmeler ve renk sırası kararlı kalsın)
  const sirali = useMemo(() => [...ogrenciler].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')), [ogrenciler]);
  const imza = useMemo(() => sirali.map((o) => o.id).join(','), [sirali]);

  // öğrenci listesi değişince olmayanlar çıkar; ilk açılışta (≤12 öğrenci) hepsi seçilir
  useEffect(() => {
    setRenk((o) => {
      const var_ = new Set(sirali.map((x) => x.id));
      const y: Record<string, number> = {};
      for (const [id, k] of Object.entries(o)) if (var_.has(id)) y[id] = k;
      if (ilk.current && ogrenciCizgileri && sirali.length > 0) {
        ilk.current = false;
        if (sirali.length <= COK_OGRENCI) sirali.forEach((x, i) => (y[x.id] = i));
      }
      return y;
    });
    setVurgu((v) => (v && sirali.some((x) => x.id === v) ? v : null));
  }, [imza, ogrenciCizgileri]); // eslint-disable-line react-hooks/exhaustive-deps

  const dolu = Object.keys(renk).length;
  const etiketli = ogrenciCizgileri && W >= ETIKET_GEN && dolu > 0;
  const sag = etiketli ? SAG_ETIKET : SAG;

  const olcek = useMemo(() => {
    const degerler: number[] = [];
    for (const p of noktalar) for (const v of [p.ort, p.en, p.cok]) if (v !== null) degerler.push(v);
    if (ogrenciCizgileri) for (const o of ogrenciler) for (const v of o.net) if (v !== null) degerler.push(v);
    if (!degerler.length) return null;
    // yuvarlak eksen: 4 aralık, adım 5'in katı (40, 50, 60…)
    const mn = Math.floor((Math.min(...degerler) - 2) / 5) * 5;
    const adim = Math.max(5, Math.ceil((Math.max(...degerler) + 2 - mn) / 4 / 5) * 5);
    return { mn, mx: mn + adim * 4 };
  }, [noktalar, ogrenciler, ogrenciCizgileri]);

  const toggle = (id: string) =>
    setRenk((o) => {
      if (id in o) {
        const { [id]: _bos, ...kalan } = o;
        return kalan;
      }
      const kullanilan = new Set(Object.values(o));
      let k = 0;
      while (kullanilan.has(k)) k++;
      if (k >= EN_COK_RENK) return o;
      return { ...o, [id]: k };
    });

  if (!noktalar.length || !olcek) return <p ref={kutu as unknown as React.Ref<HTMLParagraphElement>} className="py-10 text-center text-xs text-muted">Bu düzey için yayımlanmış deneme sonucu yok.</p>;

  const ic = { w: W - SOL - sag, h: H - UST - ALT };
  const x = (i: number) => SOL + (noktalar.length <= 1 ? ic.w / 2 : (ic.w * i) / (noktalar.length - 1));
  const y = (v: number) => UST + ic.h - (ic.h * (v - olcek.mn)) / (olcek.mx - olcek.mn);
  const adim = (olcek.mx - olcek.mn) / 4;
  const ticks = [0, 1, 2, 3, 4].map((k) => olcek.mn + adim * k);

  // çizgi: değeri olmayan denemelerde kopar
  const yol = (deg: Array<number | null>) => {
    let d = '';
    let kalem = false;
    deg.forEach((v, i) => {
      if (v === null) {
        kalem = false;
        return;
      }
      d += `${kalem ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      kalem = true;
    });
    return d;
  };
  // band: en düşük → en yüksek; öğrenci çizgileri açıkken çizilmez (kalabalık olmasın)
  const band = (() => {
    if (ogrenciCizgileri && dolu > 0) return '';
    const ust: string[] = [];
    const alt: string[] = [];
    noktalar.forEach((p, i) => {
      if (p.en === null || p.cok === null) return;
      ust.push(`${x(i).toFixed(1)} ${y(p.cok).toFixed(1)}`);
      alt.unshift(`${x(i).toFixed(1)} ${y(p.en).toFixed(1)}`);
    });
    return ust.length >= 2 ? `M${ust.join('L')}L${alt.join('L')}Z` : '';
  })();

  const secilenler = sirali.filter((o) => o.id in renk);
  const soluk = sirali.length > COK_OGRENCI ? sirali.filter((o) => !(o.id in renk)) : [];
  const vurguOgr = vurgu ? sirali.find((o) => o.id === vurgu) || null : null;

  // çizgi sonu adları
  const etiketler = (() => {
    if (!ogrenciCizgileri) return [] as Array<{ o: KoclukOgrenci; i: number; v: number; y: number }>;
    const hedef = etiketli ? secilenler : vurguOgr && vurguOgr.id in renk ? [vurguOgr] : [];
    const noktalarSon = hedef.map((o) => ({ o, s: sonNokta(o.net) })).filter((e): e is { o: KoclukOgrenci; s: { i: number; v: number } } => !!e.s);
    const sonuc: Array<{ o: KoclukOgrenci; i: number; v: number; y: number }> = [];
    const gruplar = new Map<number, typeof noktalarSon>();
    for (const e of noktalarSon) gruplar.set(e.s.i, [...(gruplar.get(e.s.i) || []), e]);
    for (const [i, l] of gruplar) {
      const yer = etiketYerleri(l.map((e) => ({ id: e.o.id, y: y(e.s.v) + 3.5 })), ETIKET_ARA, UST + 6, UST + ic.h - 1);
      for (const e of l) sonuc.push({ o: e.o, i, v: e.s.v, y: yer.get(e.o.id) ?? y(e.s.v) + 3.5 });
    }
    return sonuc;
  })();

  const p = noktalar[aktif];
  const vurguNet = vurguOgr ? vurguOgr.net[aktif] : null;
  const okuma = p
    ? `${p.sinav.ad}${p.sinav.tarih ? ` · ${kisaTarih(p.sinav.tarih)}` : ''} · grup ortalaması ${netYaz(p.ort)} net · ${p.sinav.katilan}/${uye} öğrenci girdi${p.en !== null && p.cok !== null ? ` · en düşük ${netYaz(p.en)}, en yüksek ${netYaz(p.cok)}` : ''}`
    : '';
  const vurguYazi = vurguOgr ? `${kisaAd(vurguOgr.ad)}: ${vurguNet === null || vurguNet === undefined ? 'bu denemeye girmedi' : `${netYaz(vurguNet)} net`}` : '';
  const ozetYazi = `Grup ortalaması son ${noktalar.length} denemede: ${noktalar.map((n) => netYaz(n.ort)).join(', ')} net`;
  const mouse = (e: React.PointerEvent) => e.pointerType === 'mouse';
  const ogrSuz = ara.trim() ? sirali.filter((o) => o.ad.toLocaleLowerCase('tr-TR').includes(ara.trim().toLocaleLowerCase('tr-TR'))) : sirali;
  const solgun = (id: string) => (vurgu && vurgu !== id ? 0.16 : 1);

  return (
    <div ref={kutu}>
      <p className="text-xs text-muted min-h-[1.25rem] mb-1" aria-live="polite">
        {okuma}
        {vurguYazi && <span className="ml-1 font-semibold text-fg"> · {vurguYazi}</span>}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto touch-pan-y" role="img" aria-label={ozetYazi} onPointerLeave={() => setSecili(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={SOL} x2={W - sag} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth="1" />
            <text x={SOL - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" className="fill-subtle tabular-nums">
              {Math.round(t)}
            </text>
          </g>
        ))}
        {band && <path d={band} className="fill-brand/10" />}
        {/* aktif denemenin dikey kılavuzu */}
        {ogrenciCizgileri && dolu > 0 && <line x1={x(aktif)} x2={x(aktif)} y1={UST} y2={UST + ic.h} className="stroke-line-strong" strokeWidth="1" strokeDasharray="2 3" />}
        {soluk.map((o) => (
          <path key={o.id} d={yol(o.net)} fill="none" className="stroke-muted/30" strokeWidth="1" strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {secilenler.map((o) => {
          const c = OGRENCI_RENKLERI[renk[o.id] % EN_COK_RENK];
          const on = vurgu === o.id;
          return (
            <g key={o.id} opacity={solgun(o.id)} style={{ transition: 'opacity 160ms' }}>
              <path d={yol(o.net)} fill="none" stroke={c} strokeWidth={on ? 3.2 : 2} strokeLinejoin="round" strokeLinecap="round" />
              {o.net.map((v, i) => (v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={on ? 4 : 2.8} fill="var(--color-surface)" stroke={c} strokeWidth="1.8" />))}
            </g>
          );
        })}
        <path d={yol(noktalar.map((n) => n.ort))} fill="none" className={ogrenciCizgileri && dolu > 0 ? 'stroke-fg' : 'stroke-brand'} strokeWidth={ogrenciCizgileri && dolu > 0 ? 2 : 2.4} strokeDasharray={ogrenciCizgileri && dolu > 0 ? '6 4' : undefined} strokeLinejoin="round" strokeLinecap="round" opacity={ogrenciCizgileri && dolu > 0 ? 0.85 : 1} />
        {!(ogrenciCizgileri && dolu > 0) &&
          noktalar.map((n, i) =>
            n.ort === null ? null : <circle key={n.sinav.id} cx={x(i)} cy={y(n.ort)} r={i === aktif ? 4.5 : 3} className={cx('fill-surface stroke-brand', i === aktif && 'fill-brand')} strokeWidth="2" />,
          )}
        {noktalar.map((n, i) => (W < 420 && i !== 0 && i !== son && i !== aktif ? null :
          <text key={`t${n.sinav.id}`} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" className={cx('tabular-nums', i === aktif ? 'fill-fg font-semibold' : 'fill-subtle')}>
            {kisaTarih(n.sinav.tarih) || `D${i + 1}`}
          </text>
        ))}
        {/* çizgi sonundaki adlar: renkli nokta + ad (yazı rengi hep okunur; halo ile çizgilerden ayrılır) */}
        {etiketler.map((e) => {
          const c = OGRENCI_RENKLERI[renk[e.o.id] % EN_COK_RENK];
          const ex = x(e.i) + 9;
          return (
            <g key={`e${e.o.id}`} opacity={solgun(e.o.id)} style={{ transition: 'opacity 160ms' }} pointerEvents="none">
              <circle cx={ex} cy={e.y - 3.5} r="3.2" fill={c} />
              <text x={ex + 7} y={e.y} fontSize="10.5" paintOrder="stroke" strokeWidth="3" strokeLinejoin="round" className={cx('stroke-canvas', vurgu === e.o.id ? 'fill-fg font-bold' : 'fill-fg-2 font-semibold')}>
                {kes(kisaAd(e.o.ad), 14)}
              </text>
            </g>
          );
        })}
        {/* her denemenin üstünde görünmez, geniş dokunma alanı */}
        {noktalar.map((n, i) => {
          const gen = noktalar.length <= 1 ? ic.w : ic.w / (noktalar.length - 1);
          return <rect key={`h${n.sinav.id}`} x={x(i) - gen / 2} y={UST} width={gen} height={ic.h + ALT} fill="transparent" onPointerEnter={() => setSecili(i)} onPointerDown={() => setSecili(i)} />;
        })}
        {/* öğrenci çizgisine gelince / dokununca öne çıkar (denemelerin üstünde, yalnız çizgi kalınlığında) */}
        {secilenler.map((o) => (
          <path
            key={`k${o.id}`}
            d={yol(o.net)}
            fill="none"
            stroke="transparent"
            strokeWidth="14"
            pointerEvents="stroke"
            className="cursor-pointer"
            onPointerEnter={(e) => mouse(e) && setVurgu(o.id)}
            onPointerLeave={(e) => mouse(e) && setVurgu(null)}
            onClick={() => setVurgu((v) => (v === o.id ? null : o.id))}
          >
            <title>{o.ad}</title>
          </path>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          {ogrenciCizgileri && dolu > 0 ? <svg width="18" height="4" aria-hidden><line x1="0" x2="18" y1="2" y2="2" className="stroke-fg" strokeWidth="2" strokeDasharray="5 3" /></svg> : <i className="w-4 h-0.5 rounded-full bg-brand" aria-hidden />} Grup ortalaması
        </span>
        {!(ogrenciCizgileri && dolu > 0) && (
          <span className="inline-flex items-center gap-1.5">
            <i className="w-4 h-2.5 rounded-sm bg-brand/10" aria-hidden /> En düşük – en yüksek
          </span>
        )}
      </div>
      {ogrenciCizgileri && sirali.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="text-xs font-semibold text-fg-2 mr-1">{dolu}/{sirali.length} öğrenci gösteriliyor</span>
            {sirali.length <= COK_OGRENCI && dolu < sirali.length && (
              <button type="button" className="ui-link text-xs" onClick={() => setRenk(Object.fromEntries(sirali.map((o, i) => [o.id, i])))}>
                Hepsini göster
              </button>
            )}
            {dolu > 0 && (
              <button type="button" className="ui-link text-xs" onClick={() => { setRenk({}); setVurgu(null); }}>
                Hiçbirini gösterme
              </button>
            )}
            {sirali.length > COK_OGRENCI && (
              <span className="relative ml-auto w-full sm:w-52">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
                <input className={cx(classCtrlCls, 'pl-8')} value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Öğrenci ara" aria-label="Çizgi için öğrenci ara" autoComplete="off" name="egri-ogrenci-ara" />
              </span>
            )}
          </div>
          <div className={cx('flex flex-wrap gap-1.5', sirali.length > COK_OGRENCI && 'max-h-28 overflow-y-auto pr-1')} role="group" aria-label="Çizgisi gösterilecek öğrenciler">
            {ogrSuz.map((o) => {
              const acik = o.id in renk;
              const c = acik ? OGRENCI_RENKLERI[renk[o.id] % EN_COK_RENK] : undefined;
              const dolu_ = dolu >= EN_COK_RENK && !acik;
              return (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={acik}
                  disabled={dolu_}
                  title={dolu_ ? `En çok ${EN_COK_RENK} öğrenci aynı anda gösterilir` : o.ad}
                  onClick={() => toggle(o.id)}
                  onPointerEnter={(e) => mouse(e) && acik && setVurgu(o.id)}
                  onPointerLeave={(e) => mouse(e) && setVurgu(null)}
                  className={cx(
                    'ui-secim gap-1.5 font-semibold',
                    vurgu === o.id && 'ring-2 ring-brand/40',
                    dolu_ && 'opacity-50 cursor-not-allowed',
                  )}
                >
                  <span className={cx('w-2.5 h-2.5 rounded-full shrink-0', acik ? 'ring-2 ring-white' : 'border border-line-strong')} style={c ? { background: c } : undefined} aria-hidden />
                  <span className="truncate max-w-[9rem]">{kisaAd(o.ad)}</span>
                </button>
              );
            })}
            {!ogrSuz.length && <span className="text-xs text-muted py-1">Aramaya uyan öğrenci yok.</span>}
          </div>
          {sirali.length > COK_OGRENCI && dolu === 0 && <p className="mt-2 text-xs text-muted">Çok öğrenci var: görmek istediklerinizin adına dokunun (en çok {EN_COK_RENK}). Soluk çizgiler tüm grubu gösterir.</p>}
        </div>
      )}
    </div>
  );
};
export default GelisimEgrisi;
