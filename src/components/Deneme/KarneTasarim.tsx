// ============================================================================
// Aşama 272: KARNE TASARIM DİLİ (ortak)
// 8. sınıf birleştirilmiş öğrenci karnesinin (Aşama 141, B tasarımı) yazı, kutu, tablo, sütun, renk ve
// grafik dili bütün karnelerde (5-6-7-8; öğrenci, veli, sınıf, branş, kurum) bu dosyadan gelir.
// Yalnız görünüm: hesaplar ve işleyiş lib/deneme altındadır.
// Grafikler satır içi SVG ile çizilir (grafik kütüphanesi yüklenmez).
// Aşama 628: renkler B (lib/deneme/karneRenk.ts + karneB.css); kurum logosunun rengi yalnız başlık şeridinde.
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { cx } from '../ui/kit';
import { InfoTip } from '../ui/Compact';
import { baslik as basligiYaz } from '../../lib/baslik'; // Aşama 331
import { LEVEL_INFO, levelOf, type Level } from '../../lib/deneme/analiz';
import { getKurumBrand } from '../../lib/kurumBrand';
import { kurumRenkHazirla, kurumRenkOnbellek, seritRenk, type KurumRenk } from '../../lib/kurumRenk';
import { dersRengi } from '../../lib/deneme/tekSayfaKarne';
import { DERS_KOYU, KB_ACIK, SEVIYE_ACIK, SEVIYE_KOYU, palet, temaKoyu } from '../../lib/deneme/karneRenk'; // Aşama 628
import './karneB.css'; // Aşama 628: B renkleri yalnız .karne-b alanında

export type RGB = [number, number, number];
export const rgb = (c: RGB, a?: number) => (a === undefined ? `rgb(${c[0]} ${c[1]} ${c[2]})` : `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`);
export const tint = (c: RGB, k: number): RGB => [Math.round(255 - (255 - c[0]) * k), Math.round(255 - (255 - c[1]) * k), Math.round(255 - (255 - c[2]) * k)];
/** Aşama 628: seviye rengi temaya göre (koyu temada kendi tonları; PDF LEVEL_INFO'nun açık tonlarını kullanır) */
export const lvRgb = (r: number): RGB => (temaKoyu() ? SEVIYE_KOYU : SEVIYE_ACIK)[levelOf(r)];
export const LV_TEXT: Record<Level, string> = { iyi: 'text-success-fg', tekrar: 'text-info-fg', etut: 'text-warning-fg', kritik: 'text-danger-fg' };
export const LV_CHIP: Record<Level, string> = { iyi: 'ui-chip ui-chip-success', tekrar: 'ui-chip ui-chip-info', etut: 'ui-chip ui-chip-warning', kritik: 'ui-chip ui-chip-danger' };
export const LV_ORDER: Level[] = ['iyi', 'tekrar', 'etut', 'kritik'];
export const LV_RANGE: Record<Level, string> = { iyi: '%70+', tekrar: '%50-69', etut: '%30-49', kritik: '%30 altı' };
/** Dersin karnedeki rengi (tek sayfa ve birleştirilmiş karneyle aynı). Aşama 628: koyu temada koyu takım */
export const dersRgb = (key: string, i = 0): RGB => (temaKoyu() && DERS_KOYU[key]) || dersRengi(key, i);
/** Karşılaştırma çizgisi (sınıf / kurum ortalaması) ve hedef rengi. Aşama 628: B (gri-yeşil, orman yeşili, koyu mandalina) */
export const GRI: RGB = KB_ACIK.ort;
export const YESIL: RGB = KB_ACIK.ana;
export const KIRMIZI: RGB = KB_ACIK.kotu;

// =============================================================================== Tema ve kurum rengi
/** Aşama 628: tema değişince grafikler yeniden çizilsin (renkler SVG'ye sayı olarak yazılır) */
export function useTemaKoyu(): boolean {
  const [k, setK] = useState(temaKoyu);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(() => setK(temaKoyu()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return k;
}
function useKurumRenk(): KurumRenk | null {
  const logo = getKurumBrand().logo;
  const [r, setR] = useState<KurumRenk | null>(() => kurumRenkOnbellek(logo) || null);
  useEffect(() => {
    let canli = true;
    kurumRenkHazirla(logo).then((x) => canli && setR(x));
    return () => {
      canli = false;
    };
  }, [logo]);
  return r;
}
/** Aşama 628: grafiklerin ve vurgunun rengi B'nin orman yeşili (logo rengi artık yalnız başlıktaki şeritte).
 *  Adı ve dönüş türü aynı kaldı; tema değişince yeniden hesaplanır. */
export function useVurgu(): RGB {
  const koyu = useTemaKoyu();
  return useMemo(() => palet(koyu).ana, [koyu]);
}
/** SVG grafik kutunun gerçek genişliğinde çizilir; yazılar geniş ekranda büyümez */
export function useGenislik(varsayilan: number): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(varsayilan);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((e) => {
      const g = Math.round(e[0].contentRect.width);
      if (g > 0) setW((o) => (Math.abs(o - g) > 2 ? g : o));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// =============================================================================== Başlık
/**
 * Aşama 628: karnenin başlığı B düzeninde. Beyaz kart; üstte kurum logosunun renginde 4 px şerit ve logo kutusu
 * (Mustafa 8 Ara: logo rengi imza olarak kalır, puanı ve grafikleri boyamaz). Altında büyük rakamlı kutular:
 * ilk kutu (daire) orman yeşili dolgulu, yan kutular beyaz. Parametreler eskisiyle aynı.
 */
export const KarneBant: React.FC<{
  ust: string;
  baslik: string;
  alt: React.ReactNode;
  cipler: React.ReactNode[];
  daire: { etiket: string; deger: string; alt?: string };
  yan: Array<[string, string]>;
}> = ({ ust, baslik, alt, cipler, daire, yan }) => {
  const kRenk = useKurumRenk();
  const brand = getKurumBrand();
  const logoRenk = useMemo(() => (kRenk ? seritRenk(kRenk).zemin : null), [kRenk]);
  const bas = (brand.name || 'K')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toLocaleUpperCase('tr-TR'))
    .join('');
  const cip = cipler.filter(Boolean);
  return (
    <div className="kb-bas" style={logoRenk ? ({ '--kb-logo': rgb(logoRenk) } as React.CSSProperties) : undefined}>
      <div className="kb-bas-ust">
        <div className="kb-logo" aria-hidden>
          {brand.logo ? <img src={brand.logo} alt="" /> : bas}
        </div>
        <div className="min-w-0 flex-1">
          <p className="kb-eyebrow">{ust}</p>
          <h3 className="kb-baslik truncate">{baslik}</h3>
          <p className="text-xs text-muted">{alt}</p>
        </div>
        {cip.length > 0 && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {cip.map((c, i) => (
              <span key={i} className="kb-cip">
                {c}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="kb-kpi">
        <div className="kb-k ana">
          <p className="kb-k-l">{daire.etiket}</p>
          <p className="kb-k-v">{daire.deger}</p>
          {daire.alt && <p className="kb-k-d">{daire.alt}</p>}
        </div>
        {yan.map(([k, v]) => (
          <div key={k} className="kb-k">
            <p className="kb-k-l">{k}</p>
            <p className="kb-k-v" style={{ fontSize: v.length > 12 ? 18 : undefined }}>
              {v}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

// =============================================================================== Bölüm
/**
 * Karne bölümü: kart, kalın başlık, altında açıklama. tablo: gövde kenardan kenara (tablo için),
 * başlık altta ince çizgiyle ayrılır.
 */
export const KBolum: React.FC<{
  baslik?: React.ReactNode;
  aciklama?: React.ReactNode;
  bilgi?: React.ReactNode;
  sag?: React.ReactNode;
  tablo?: boolean;
  id?: string;
  className?: string;
  children?: React.ReactNode;
}> = ({ baslik, aciklama, bilgi, sag, tablo, id, className, children }) => {
  const bas = (baslik || sag) && (
    <div className={cx('flex flex-wrap items-start justify-between gap-2', tablo && 'px-4 pb-3 pt-4 sm:px-5')}>
      <div className="min-w-0">
        {baslik && (
          <h3 className="flex items-center gap-1.5 text-base font-extrabold text-fg">
            {basligiYaz(baslik)}
            {bilgi && <InfoTip text={bilgi} />}
          </h3>
        )}
        {aciklama && <p className="mt-0.5 text-xs text-muted">{aciklama}</p>}
      </div>
      {sag && <div className="flex shrink-0 flex-wrap items-center gap-2">{sag}</div>}
    </div>
  );
  if (tablo)
    return (
      <section id={id} className={cx('ui-card overflow-hidden', className)}>
        {bas}
        <div className={cx('overflow-x-auto', !!bas && 'border-t border-line')}>{children}</div>
      </section>
    );
  return (
    <section id={id} className={cx('ui-card ui-card-pad space-y-3', className)}>
      {bas}
      {children}
    </section>
  );
};

/** Bölüm içindeki alt kart (ders kartı gibi): ince kenar, üstte ders rengiyle şerit */
export const KAltKart: React.FC<{ renk?: RGB; className?: string; children: React.ReactNode }> = ({ renk, className, children }) => (
  <div className={cx('overflow-hidden rounded-2xl border border-line bg-surface', className)}>
    {renk && <div className="h-1" style={{ background: rgb(renk) }} />}
    {children}
  </div>
);

/** Açıklama satırı (renkli kutu yerine sade, küçük yazı) */
export const KNot: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <p className={cx('flex items-start gap-1.5 text-xs leading-relaxed text-muted', className)}>
    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
    <span>{children}</span>
  </p>
);

// =============================================================================== Özet kutusu
type Ton = 'success' | 'info' | 'warning' | 'danger' | 'muted';
const TON_KUTU: Record<Ton, string> = {
  success: 'border-success/30 bg-success-soft',
  info: 'border-info/30 bg-info-soft',
  warning: 'border-warning/30 bg-warning-soft',
  danger: 'border-danger/30 bg-danger-soft',
  muted: 'border-line bg-surface', // Aşama 628: B'de kutular beyaz
};
const TON_YAZI: Record<Ton, string> = { success: 'text-success-fg', info: 'text-info-fg', warning: 'text-warning-fg', danger: 'text-danger-fg', muted: 'text-fg' };

/** Özet kutusu: küçük üst başlık, büyük kalın sayı, altında açıklama. vurgu: kurum rengiyle (son puan gibi) */
export const KKutu: React.FC<{
  etiket: React.ReactNode;
  deger: React.ReactNode;
  alt?: React.ReactNode;
  ton?: Ton;
  vurgu?: boolean;
  className?: string;
  children?: React.ReactNode;
}> = ({ etiket, deger, alt, ton, vurgu, className, children }) => {
  // Aşama 628: B kutusu — vurgu kutusu orman yeşili dolgulu (kb-k ana), diğerleri beyaz; sayı büyük ve sade
  if (vurgu)
    return (
      <div className={cx('kb-k ana', className)}>
        <p className="kb-k-l flex items-center gap-1">{etiket}</p>
        <p className="kb-k-v" style={{ fontSize: 24 }}>
          {deger}
        </p>
        {children}
        {alt && <div className="kb-k-d">{alt}</div>}
      </div>
    );
  return (
    <div className={cx('rounded-xl border p-3', TON_KUTU[ton || 'muted'], className)}>
      <p className={cx('flex items-center gap-1 text-xs text-muted', ton && ton !== 'muted' && TON_YAZI[ton])}>{etiket}</p>
      <p className={cx('text-2xl font-bold leading-tight tracking-tight tabular-nums', TON_YAZI[ton || 'muted'])}>{deger}</p>
      {children}
      {alt && <div className="text-xs text-muted">{alt}</div>}
    </div>
  );
};

// =============================================================================== Tablo
/** Karne tablolarının sınıfları (birleştirilmiş karnenin deneme tablosu) */
export const KT = {
  tablo: 'w-full text-left text-xs text-fg-2',
  bas: 'border-b border-line text-xs text-muted', // Aşama 628: B — zeminsiz, büyük harfsiz başlık
  th: 'px-3 py-2 font-semibold',
  thc: 'px-2 py-2 text-center font-semibold',
  govde: 'divide-y divide-line',
  satir: 'hover:bg-surface-2/30',
  td: 'px-3 py-1.5',
  tdc: 'px-2 py-1.5 text-center tabular-nums',
  toplam: 'bg-surface-2/60 font-bold text-fg',
  /** kaydırmalı tablolarda yapışkan ilk sütun */
  yapisik: 'sticky left-0 z-10 bg-surface',
};
/** Tablonun ders sütun başlığı. Aşama 628: yazı okunur renkte, yanında ders renginde küçük kare */
export const DersBaslik: React.FC<{ ad: string; renk: RGB; alt?: string; className?: string }> = ({ ad, renk, alt, className }) => (
  <th className={cx(KT.thc, className)}>
    <span className="kb-ders justify-center font-semibold">
      <i style={{ background: rgb(renk) }} aria-hidden />
      {ad}
    </span>
    {alt && <span className="block text-3xs font-normal normal-case tracking-normal text-muted">{alt}</span>}
  </th>
);
/** Ders adı (satır başı). Aşama 628: okunur renkte kalın, solda ders renginde küçük kare */
export const DersAd: React.FC<{ ad: React.ReactNode; renk: RGB; className?: string }> = ({ ad, renk, className }) => (
  <span className={cx('kb-ders', className)}>
    <i style={{ background: rgb(renk) }} aria-hidden />
    {ad}
  </span>
);

// =============================================================================== Seviye (başarı yüzdesi)
/** Seviye açıklaması: renkli noktalar ve aralıklar */
export const SeviyeLejant: React.FC<{ kurum?: boolean; sorulmadi?: boolean; not?: React.ReactNode }> = ({ kurum, sorulmadi, not }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-2">
    {LV_ORDER.map((k) => (
      <span key={k} className="inline-flex items-center gap-1">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: rgb(LEVEL_INFO[k].rgb) }} />
        {LEVEL_INFO[k].label} {LV_RANGE[k]}
      </span>
    ))}
    {sorulmadi && (
      <span className="inline-flex items-center gap-1">
        <span className="h-2.5 w-2.5 rounded-full border border-dashed border-muted" /> Sorulmadı
      </span>
    )}
    {not && <span className="text-muted">{not}</span>}
    {kurum && (
      <span className="inline-flex items-center gap-1 sm:ml-auto">
        <span className="h-3 w-0.5 rounded bg-fg" /> Kurum
      </span>
    )}
  </div>
);
/** Başarı yüzdesi: seviye renginde kalın yazı */
export const Yuzde: React.FC<{ v: number | null | undefined; className?: string }> = ({ v, className }) =>
  v === null || v === undefined ? <span className="text-subtle">—</span> : <span className={cx('font-extrabold tabular-nums', LV_TEXT[levelOf(v)], className)}>%{v}</span>;
/** Seviye noktası */
export const SeviyeNokta: React.FC<{ v: number; className?: string }> = ({ v, className }) => (
  <span className={cx('inline-block h-2 w-2 shrink-0 rounded-full', className)} style={{ background: rgb(lvRgb(v)) }} title={LEVEL_INFO[levelOf(v)].label} />
);
/** Başarı çubuğu: seviye renginde; kurum verilirse siyah çizgi */
// Aşama 741: isaretAdi — çizginin adı (varsayılan "Kurum"; branş karnesinde "Sınıf ort.")
export const SeviyeCubuk: React.FC<{ v: number; kurum?: number | null; renk?: RGB; className?: string; isaretAdi?: string }> = ({ v, kurum, renk, className, isaretAdi = 'Kurum' }) => (
  <div className={cx('relative', className)}>
    <div className="h-2.5 rounded-full bg-surface-2">
      <div className="h-full rounded-full" style={{ width: `${Math.max(3, Math.min(100, v))}%`, background: rgb(renk || lvRgb(v)) }} />
    </div>
    {kurum !== null && kurum !== undefined && (
      <span className="absolute -top-1 bottom-[-4px] w-0.5 rounded bg-fg" style={{ left: `calc(${Math.max(0, Math.min(100, kurum))}% - 1px)` }} title={`${isaretAdi} %${kurum}`} />
    )}
  </div>
);
/** Isı tablosu hücresi: seviye renginde daire, içinde yüzde; boşsa kesikli boş daire (sorulmadı) */
// Aşama 628: daire yerine yumuşak zeminli hücre (yeşil → mandalina), sayı hep okunur renkte; adı ve parametreleri aynı
export const IsiDaire: React.FC<{ v: number | null; title?: string; kucuk?: boolean }> = ({ v, title, kucuk }) =>
  v === null ? (
    <span className={cx('kb-hucre bos mx-auto', kucuk && 'kucuk')} title={title || 'Sorulmadı'} />
  ) : (
    <span className={cx('kb-hucre mx-auto', `kb-sv-${levelOf(v)}`, kucuk && 'kucuk')} title={title}>
      {kucuk ? '' : v}
    </span>
  );
/** Yön (artış / düşüş) yazısı: yeşil / kırmızı kalın */
export const Fark: React.FC<{ v: number | null | undefined; bicim: (n: number) => string; esik?: number; ok?: boolean; className?: string }> = ({ v, bicim, esik = 0.005, ok = true, className }) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return <span className="text-subtle">—</span>;
  if (Math.abs(v) < esik) return <span className={cx('text-muted tabular-nums', className)}>{ok ? 'sabit' : '0'}</span>;
  return (
    <span className={cx('font-bold tabular-nums', v > 0 ? 'text-success-fg' : 'text-danger-fg', className)}>
      {/* Aşama 628: yön renk körü gözde de okunsun (▲ ▼) */}
      <span aria-hidden className="mr-0.5 text-[0.7em]">
        {v > 0 ? '▲' : '▼'}
      </span>
      {v > 0 ? '+' : '-'}
      {bicim(Math.abs(v))}
    </span>
  );
};

// =============================================================================== Küçük gidişat çizgisi
export const Gidis: React.FC<{ degerler: Array<number | null>; renk: RGB; min?: number; max?: number; genislik?: number }> = ({ degerler, renk, min, max, genislik = 60 }) => {
  const n = degerler.length;
  const v = degerler.filter((x): x is number => x !== null);
  if (v.length < 2) return <span className="text-subtle">—</span>;
  const lo = min ?? Math.min(...v);
  const hi = max ?? Math.max(...v);
  const span = Math.max(1e-6, hi - lo);
  const W = genislik;
  const pts = degerler
    .map((x, i) => (x === null ? null : ([n === 1 ? W / 2 : 2 + ((W - 4) * i) / (n - 1), 16 - ((x - lo) / span) * 13] as const)))
    .filter((p): p is readonly [number, number] => !!p);
  return (
    <svg viewBox={`0 0 ${W} 18`} className="mx-auto block h-[18px]" style={{ width: W }} aria-hidden>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={rgb(renk)} strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="1.8" fill={rgb(renk)} />
    </svg>
  );
};

// =============================================================================== Grafikler
export type Seri = {
  ad: string;
  degerler: Array<number | null>;
  /** ana: kalın vurgu çizgisi, alanı dolu, değerleri yazılı · karsi: gri kesik çizgi · ince: renkli ince çizgi */
  tur?: 'ana' | 'karsi' | 'ince';
  renk?: RGB;
};
const adimSec = (aralik: number) => {
  const ham = aralik / 5;
  const us = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, ham))));
  const k = ham / us;
  return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * us;
};
const kisalt = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const sayi = (v: number) => (Math.round(v * 100) / 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

/** Grafiğin altındaki seri açıklaması */
export const GrafikLejant: React.FC<{ ogeler: Array<{ ad: string; renk: RGB; kesik?: boolean }> }> = ({ ogeler }) => (
  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-2">
    {ogeler.map((o) => (
      <span key={o.ad} className="inline-flex items-center gap-1">
        <svg width="16" height="6" aria-hidden>
          <line x1="0" x2="16" y1="3" y2="3" stroke={rgb(o.renk)} strokeWidth="2.2" strokeDasharray={o.kesik ? '4 3' : undefined} />
        </svg>
        {o.ad}
      </span>
    ))}
  </div>
);

/** Çizgi grafiği (birleştirilmiş karnedeki puan gelişimi grafiğinin dili) */
export const KCizgi: React.FC<{
  etiketler: Array<{ ust: string; alt?: string }>;
  seriler: Seri[];
  hedef?: { deger: number; ad: string } | null;
  bicim?: (v: number) => string;
  min?: number;
  max?: number;
  yukseklik?: number;
  lejant?: boolean;
  /** Aşama 629: ana ile karşı seri arasındaki alan (fark) boyanır; son noktada fark yazılır */
  farkAlani?: boolean;
}> = ({ etiketler, seriler, hedef, bicim = sayi, min, max, yukseklik = 230, lejant, farkAlani }) => {
  const vurgu = useVurgu();
  const P = palet(useTemaKoyu()); // Aşama 628: B renkleri, tema değişince yeniden çizilir
  const [kutu, gen] = useGenislik(520);
  const n = etiketler.length;
  const W = Math.max(260, gen);
  const H = yukseklik;
  const L = 36;
  const R = 14;
  const T = 18;
  const B = etiketler.some((e) => e.alt) ? 32 : 20;
  const renkOf = (s: Seri) => s.renk || (s.tur === 'karsi' ? P.ort : vurgu);
  const hepsi = [...seriler.flatMap((s) => s.degerler), hedef ? hedef.deger : null].filter((v): v is number => v !== null && Number.isFinite(v));
  if (!n || !hepsi.length) return <div ref={kutu} className="py-16 text-center text-xs text-muted">Gösterilecek veri yok.</div>;
  let lo = min ?? Math.min(...hepsi);
  let hi = max ?? Math.max(...hepsi);
  if (hi - lo < 1e-6) {
    lo -= 1;
    hi += 1;
  }
  const adim = adimSec(hi - lo);
  if (min === undefined) lo = Math.floor(lo / adim) * adim;
  if (max === undefined) hi = Math.ceil(hi / adim) * adim;
  const X = (i: number) => (n === 1 ? (L + W - R) / 2 : L + ((W - L - R) * i) / (n - 1));
  const Y = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - B - T);
  const cizgi = (vals: Array<number | null>) =>
    vals
      .map((v, i) => (v === null ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`))
      .filter(Boolean)
      .join(' ');
  const cizgiler: number[] = [];
  for (let v = lo; v <= hi + adim / 2; v += adim) cizgiler.push(Math.round(v * 1000) / 1000);
  const her = n > 8 ? Math.ceil(n / 8) : 1;
  const ana = seriler.find((s) => s.tur === 'ana');
  const karsi = seriler.find((s) => s.tur === 'karsi');
  /** ilk ve son etiket kutunun dışına taşmasın */
  const capa = (i: number) => (n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle');
  const capaX = (i: number) => X(i) + (n > 1 && i === 0 ? -4 : n > 1 && i === n - 1 ? 4 : 0);
  const anaPts = ana ? ana.degerler.map((v, i) => (v === null ? null : ([X(i), Y(v)] as const))).filter((p): p is readonly [number, number] => !!p) : [];
  return (
    <div ref={kutu}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label={seriler.map((s) => s.ad).join(', ')}>
        {anaPts.length >= 2 && !farkAlani && <polygon points={`${anaPts[0][0]},${H - B} ${anaPts.map((p) => p.join(',')).join(' ')} ${anaPts[anaPts.length - 1][0]},${H - B}`} fill={rgb(renkOf(ana!), 0.12)} />}
        {farkAlani &&
          ana &&
          karsi &&
          (() => {
            // Aşama 629: iki çizginin ikisinin de değeri olan noktalar arasında fark alanı (sınıf üstteyse yeşil, alttaysa mandalina)
            const ortak = ana.degerler.map((v, i) => (v !== null && karsi.degerler[i] !== null ? i : -1)).filter((i) => i >= 0);
            if (ortak.length < 2) return null;
            const ust = ortak.map((i) => `${X(i)},${Y(ana.degerler[i]!)}`).join(' ');
            const alt = ortak
              .slice()
              .reverse()
              .map((i) => `${X(i)},${Y(karsi.degerler[i]!)}`)
              .join(' ');
            const son = ortak[ortak.length - 1];
            const fark = ana.degerler[son]! - karsi.degerler[son]!;
            return (
              <g>
                <polygon points={`${ust} ${alt}`} fill={rgb(fark >= 0 ? P.ana : P.vurgu, 0.13)} />
                <text x={X(son) - 8} y={(Y(ana.degerler[son]!) + Y(karsi.degerler[son]!)) / 2 + 3.5} textAnchor="end" fontSize="10" fill={rgb(P.soluk)}>
                  {`${fark >= 0 ? '+' : '−'}${bicim(Math.abs(fark))}`}
                </text>
              </g>
            );
          })()}
        {cizgiler.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} className="stroke-line" strokeWidth="0.8" />
            <text x={L - 5} y={Y(t) + 3.5} textAnchor="end" fontSize="10" className="fill-muted">
              {sayi(t)}
            </text>
          </g>
        ))}
        {hedef && hedef.deger >= lo && hedef.deger <= hi && (
          <g>
            <line x1={L} x2={W - R} y1={Y(hedef.deger)} y2={Y(hedef.deger)} stroke={rgb(P.ana)} strokeWidth="1.2" strokeDasharray="6 5" opacity="0.75" />
            <text x={L + 4} y={Y(hedef.deger) - 4} fontSize="10" fontWeight="600" fill={rgb(P.soluk)}>
              {hedef.ad}
            </text>
          </g>
        )}
        {seriler
          .filter((s) => s.tur !== 'ana')
          .map((s) => (
            <g key={s.ad}>
              <polyline
                points={cizgi(s.degerler)}
                fill="none"
                stroke={rgb(renkOf(s))}
                strokeWidth={s.tur === 'karsi' ? 1.5 : 1.8}
                strokeDasharray={s.tur === 'karsi' ? '4 3' : undefined}
                strokeLinejoin="round"
              />
              {s.tur !== 'karsi' &&
                s.degerler.map((v, i) =>
                  v === null ? null : (
                    <circle key={i} cx={X(i)} cy={Y(v)} r="2.6" fill={i === n - 1 ? rgb(renkOf(s)) : rgb(P.kart)} stroke={rgb(renkOf(s))} strokeWidth="1.3">
                      <title>{`${s.ad} · ${etiketler[i].ust}: ${bicim(v)}`}</title>
                    </circle>
                  )
                )}
            </g>
          ))}
        {ana && (
          <g>
            <polyline points={cizgi(ana.degerler)} fill="none" stroke={rgb(renkOf(ana))} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
            {ana.degerler.map((v, i) => {
              if (v === null) return null;
              const k = karsi?.degerler[i] ?? null;
              return (
                <g key={i}>
                  {/* Aşama 628: son nokta dolu ve büyük; içi boş noktalar kart renginde (koyu temada beyaz değil) */}
                  <circle cx={X(i)} cy={Y(v)} r={i === n - 1 ? 5 : 3.6} fill={i === n - 1 ? rgb(renkOf(ana)) : rgb(P.kart)} stroke={i === n - 1 ? rgb(P.kart) : rgb(renkOf(ana))} strokeWidth="2">
                    <title>{`${ana.ad} · ${etiketler[i].ust}: ${bicim(v)}`}</title>
                  </circle>
                  {/* Aşama 628: her noktada sayı yok; yalnız son değer (ve 3 ya da daha az noktada hepsi), yazı okunur renkte */}
                  {(n <= 3 || i === n - 1) && (
                    <text x={capaX(i)} y={k === null || v >= k ? Y(v) - 9 : Y(v) + 16} textAnchor={capa(i)} fontSize="11" fontWeight="700" fill={rgb(P.yazi)}>
                      {bicim(v)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
        {etiketler.map((e, i) =>
          i % her && i !== n - 1 ? null : (
            <g key={`l${i}`}>
              <text x={capaX(i)} y={H - B + 15} textAnchor={capa(i)} fontSize="10" className="fill-fg-2">
                {kisalt(e.ust, 12)}
              </text>
              {e.alt && (
                <text x={capaX(i)} y={H - B + 27} textAnchor={capa(i)} fontSize="9" className="fill-muted">
                  {e.alt}
                </text>
              )}
            </g>
          )
        )}
      </svg>
      {lejant && <GrafikLejant ogeler={[...seriler.map((s) => ({ ad: s.ad, renk: renkOf(s), kesik: s.tur === 'karsi' })), ...(hedef ? [{ ad: 'Hedef', renk: P.ana, kesik: true }] : [])]} />}
    </div>
  );
};

/**
 * Sütun grafiği. Tek seri: her sütun kendi renginde (renkler) ya da vurgu renginde; eksi değerler sıfırın altına iner.
 * Çok seri: yan yana, seri renkleriyle (ilk seri vurgu, sonrakiler gri tonları ya da verilen renk).
 */
export const KSutun: React.FC<{
  etiketler: Array<{ ust: string; alt?: string }>;
  seriler: Array<{ ad: string; degerler: Array<number | null>; renk?: RGB; renkler?: Array<RGB | null> }>;
  bicim?: (v: number) => string;
  yukseklik?: number;
  lejant?: boolean;
  min?: number;
  max?: number;
}> = ({ etiketler, seriler, bicim = sayi, yukseklik = 230, lejant, min, max }) => {
  const vurgu = useVurgu();
  const P = palet(useTemaKoyu()); // Aşama 628
  const [kutu, gen] = useGenislik(520);
  const n = etiketler.length;
  const W = Math.max(260, gen);
  const H = yukseklik;
  const L = 36;
  const R = 10;
  const T = 16;
  const B = etiketler.some((e) => e.alt) ? 32 : 20;
  const hepsi = seriler.flatMap((s) => s.degerler).filter((v): v is number => v !== null && Number.isFinite(v));
  if (!n || !hepsi.length) return <div ref={kutu} className="py-16 text-center text-xs text-muted">Gösterilecek veri yok.</div>;
  let lo = Math.min(0, min ?? Math.min(...hepsi));
  let hi = Math.max(0, max ?? Math.max(...hepsi));
  if (hi - lo < 1e-6) hi = lo + 1;
  const adim = adimSec(hi - lo);
  lo = Math.floor(lo / adim) * adim;
  hi = Math.ceil(hi / adim) * adim;
  const Y = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - B - T);
  const grup = (W - L - R) / n;
  const ns = seriler.length;
  const sw = Math.min(34, (grup * 0.7) / ns);
  const renkOf = (si: number, i: number): RGB => seriler[si].renkler?.[i] || seriler[si].renk || (si === 0 ? vurgu : si === 1 ? P.ort : P.cizgi);
  const cizgiler: number[] = [];
  for (let v = lo; v <= hi + adim / 2; v += adim) cizgiler.push(Math.round(v * 1000) / 1000);
  const yaz = ns === 1 || n * ns <= 12;
  return (
    <div ref={kutu}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label={seriler.map((s) => s.ad).join(', ')}>
        {cizgiler.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} className={t === 0 ? 'stroke-muted' : 'stroke-line'} strokeWidth={t === 0 ? 1 : 0.8} />
            <text x={L - 5} y={Y(t) + 3.5} textAnchor="end" fontSize="10" className="fill-muted">
              {sayi(t)}
            </text>
          </g>
        ))}
        {etiketler.map((e, i) => {
          const x0 = L + grup * i + (grup - sw * ns) / 2;
          return (
            <g key={i}>
              {seriler.map((s, si) => {
                const v = s.degerler[i];
                if (v === null || v === undefined) return null;
                const y1 = Y(Math.max(0, v));
                const y2 = Y(Math.min(0, v));
                const h = Math.max(1, y2 - y1);
                const x = x0 + sw * si;
                return (
                  <g key={si}>
                    <rect x={x + 1} y={y1} width={Math.max(2, sw - 2)} height={h} rx="4" fill={rgb(renkOf(si, i))}>
                      <title>{`${s.ad} · ${e.ust}: ${bicim(v)}`}</title>
                    </rect>
                    {yaz && (
                      <text x={x + sw / 2} y={v >= 0 ? y1 - 4 : y2 + 11} textAnchor="middle" fontSize="10" fontWeight="700" fill={rgb(P.yazi)}>
                        {bicim(v)}
                      </text>
                    )}
                  </g>
                );
              })}
              <text x={L + grup * i + grup / 2} y={H - B + 15} textAnchor="middle" fontSize="10" className="fill-fg-2">
                {kisalt(e.ust, Math.max(6, Math.floor(grup / 6)))}
              </text>
              {e.alt && (
                <text x={L + grup * i + grup / 2} y={H - B + 27} textAnchor="middle" fontSize="9" className="fill-muted">
                  {e.alt}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {lejant && ns > 1 && <GrafikLejant ogeler={seriler.map((s, si) => ({ ad: s.ad, renk: renkOf(si, -1) }))} />}
    </div>
  );
};

/** Grafik kartı: kalın başlık, yanında küçük açıklama (birleştirilmiş karnedeki "Puan gelişimi" kartı) */
export const KGrafikKart: React.FC<{ baslik: string; aciklama?: string; className?: string; children: React.ReactNode }> = ({ baslik, aciklama, className, children }) => (
  <section className={cx('ui-card ui-card-pad', className)}>
    {/* Aşama 628: B — kalın başlık, altında açıklama */}
    <p className="text-sm font-bold text-fg">{baslik}</p>
    {aciklama && <p className="mb-2 text-xs text-muted">{aciklama}</p>}
    {children}
  </section>
);
