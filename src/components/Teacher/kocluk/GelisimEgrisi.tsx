// Aşama 491: Koçluk grubu › gelişim eğrisi. Seçili düzeyin yayımlanmış denemelerinde grup ortalaması (kalın çizgi),
// girenlerin en düşük–en yüksek bandı ve istenirse her öğrencinin çizgisi. Sıralama yok: öğrenci çizgileri soluk, adsız
// (adı tablo gösterir). Çubuğun üstüne gelince / dokununca o denemenin okuması yazıyla görünür (aria-live).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '../../ui/kit';
import { kisaTarih, netYaz, type EgriNoktasi, type KoclukOgrenci } from '../../../lib/kocluk';

// çizim kutunun gerçek genişliğinde yapılır: telefonda yazılar küçülmez
const H = 220;
const SOL = 34;
const SAG = 12;
const UST = 12;
const ALT = 28;

export const GelisimEgrisi: React.FC<{ noktalar: EgriNoktasi[]; ogrenciler: KoclukOgrenci[]; ogrenciCizgileri: boolean; uye: number }> = ({ noktalar, ogrenciler, ogrenciCizgileri, uye }) => {
  const [secili, setSecili] = useState<number | null>(null);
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

  if (!noktalar.length || !olcek) return <p ref={kutu as unknown as React.Ref<HTMLParagraphElement>} className="py-10 text-center text-xs text-muted">Bu düzey için yayımlanmış deneme sonucu yok.</p>;

  const ic = { w: W - SOL - SAG, h: H - UST - ALT };
  const x = (i: number) => SOL + (noktalar.length <= 1 ? ic.w / 2 : (ic.w * i) / (noktalar.length - 1));
  const y = (v: number) => UST + ic.h - (ic.h * (v - olcek.mn)) / (olcek.mx - olcek.mn);
  const adim = (olcek.mx - olcek.mn) / 4;
  const ticks = [0, 1, 2, 3, 4].map((k) => olcek.mn + adim * k);

  // grup çizgisi: ortalaması olmayan denemelerde kopar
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
  // band: en düşük → en yüksek (yalnız ikisi de dolu ardışık noktalar)
  const band = (() => {
    const ust: string[] = [];
    const alt: string[] = [];
    noktalar.forEach((p, i) => {
      if (p.en === null || p.cok === null) return;
      ust.push(`${x(i).toFixed(1)} ${y(p.cok).toFixed(1)}`);
      alt.unshift(`${x(i).toFixed(1)} ${y(p.en).toFixed(1)}`);
    });
    return ust.length >= 2 ? `M${ust.join('L')}L${alt.join('L')}Z` : '';
  })();

  const p = noktalar[aktif];
  const okuma = p
    ? `${p.sinav.ad}${p.sinav.tarih ? ` · ${kisaTarih(p.sinav.tarih)}` : ''} · grup ortalaması ${netYaz(p.ort)} net · ${p.sinav.katilan}/${uye} öğrenci girdi${p.en !== null && p.cok !== null ? ` · en düşük ${netYaz(p.en)}, en yüksek ${netYaz(p.cok)}` : ''}`
    : '';
  const ozetYazi = `Grup ortalaması son ${noktalar.length} denemede: ${noktalar.map((n) => netYaz(n.ort)).join(', ')} net`;

  return (
    <div ref={kutu}>
      <p className="text-xs text-muted min-h-[1.25rem] mb-1" aria-live="polite">
        {okuma}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto touch-pan-y" role="img" aria-label={ozetYazi} onPointerLeave={() => setSecili(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={SOL} x2={W - SAG} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth="1" />
            <text x={SOL - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" className="fill-subtle tabular-nums">
              {Math.round(t)}
            </text>
          </g>
        ))}
        {band && <path d={band} className="fill-brand/10" />}
        {ogrenciCizgileri &&
          ogrenciler.map((o) => (
            <path key={o.id} d={yol(o.net)} fill="none" className="stroke-muted/40" strokeWidth="1" strokeLinejoin="round" strokeLinecap="round" />
          ))}
        <path d={yol(noktalar.map((n) => n.ort))} fill="none" className="stroke-brand" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        {noktalar.map((n, i) =>
          n.ort === null ? null : <circle key={n.sinav.id} cx={x(i)} cy={y(n.ort)} r={i === aktif ? 4.5 : 3} className={cx('fill-surface stroke-brand', i === aktif && 'fill-brand')} strokeWidth="2" />,
        )}
        {noktalar.map((n, i) => (W < 420 && i !== 0 && i !== son && i !== aktif ? null :
          <text key={`t${n.sinav.id}`} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" className={cx('tabular-nums', i === aktif ? 'fill-fg font-semibold' : 'fill-subtle')}>
            {kisaTarih(n.sinav.tarih) || `D${i + 1}`}
          </text>
        ))}
        {/* her denemenin üstünde görünmez, geniş dokunma alanı */}
        {noktalar.map((n, i) => {
          const gen = noktalar.length <= 1 ? ic.w : ic.w / (noktalar.length - 1);
          return <rect key={`h${n.sinav.id}`} x={x(i) - gen / 2} y={UST} width={gen} height={ic.h + ALT} fill="transparent" onPointerEnter={() => setSecili(i)} onPointerDown={() => setSecili(i)} />;
        })}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <i className="w-4 h-0.5 rounded-full bg-brand" aria-hidden /> Grup ortalaması
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-4 h-2.5 rounded-sm bg-brand/10" aria-hidden /> En düşük – en yüksek
        </span>
        {ogrenciCizgileri && (
          <span className="inline-flex items-center gap-1.5">
            <i className="w-4 h-px bg-muted/60" aria-hidden /> Öğrenciler
          </span>
        )}
      </div>
    </div>
  );
};
export default GelisimEgrisi;
