// ============================================================================
// Aşama 526: Koçluk öğrenci dosyası bölümleri (OgrenciPenceresi sekmeleri).
//  Özet kutuları, haftalık plan (hafta ileri/geri), soru takibi (28 gün + ders), denemeler (ders netleri),
//  ödev ve etüt, ders devamsızlığı. Veri kocluk_ogrenci_dosya'dan (sql/526); bu dosya yalnız çizer.
// ============================================================================
import React, { useMemo } from 'react';
import { BookOpen, CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardList, Clock, GraduationCap, ListChecks, Target, TrendingDown, TrendingUp, UserX } from 'lucide-react';
import { cx } from '../../ui/kit';
import {
  aralikSoru, dosyaPlanOzeti, gunAdi, haftaHedefi, kisaTarih, netYaz, odevDurumu, ODEV_DURUM_ADI, planGunleri, puanYaz, soruSerisi, YOKLAMA_ADI,
  type KoclukDosya, type OdevDurumu,
} from '../../../lib/kocluk';

type Ton = 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';
const TON: Record<Ton, { kutu: string; ikon: string; yazi: string }> = {
  brand: { kutu: 'bg-brand-soft/70 border-brand/20', ikon: 'bg-brand text-white', yazi: 'text-brand-fg' },
  success: { kutu: 'bg-success-soft/70 border-success/20', ikon: 'bg-success text-white', yazi: 'text-success-fg' },
  warning: { kutu: 'bg-warning-soft/70 border-warning/25', ikon: 'bg-warning text-white', yazi: 'text-warning-fg' },
  danger: { kutu: 'bg-danger-soft/70 border-danger/20', ikon: 'bg-danger text-white', yazi: 'text-danger-fg' },
  info: { kutu: 'bg-info-soft/70 border-info/20', ikon: 'bg-info text-white', yazi: 'text-info-fg' },
  neutral: { kutu: 'bg-surface-2/70 border-line', ikon: 'bg-surface-3 text-fg-2', yazi: 'text-fg' },
};

const Bos: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="py-6 text-center text-xs text-muted">{children}</p>;
const Baslik: React.FC<{ children: React.ReactNode; sag?: React.ReactNode }> = ({ children, sag }) => (
  <div className="flex items-center justify-between gap-2 mb-2 min-h-8">
    <h3 className="ui-eyebrow">{children}</h3>
    {sag}
  </div>
);

// ---------------------------------------------------------------- Özet kutuları
const Kutu: React.FC<{ ton: Ton; Ikon: typeof Target; e: string; deger: React.ReactNode; alt?: React.ReactNode; oran?: number | null; onClick?: () => void }> = ({ ton, Ikon, e, deger, alt, oran, onClick }) => {
  const t = TON[ton];
  const Etiket = onClick ? 'button' : 'div';
  return (
    <Etiket
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx('flex flex-col min-w-0 rounded-2xl border p-3 text-left transition-[transform,box-shadow] duration-200', t.kutu, onClick && 'hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 focus-visible:outline-2 focus-visible:outline-brand')}
    >
      <span className="flex items-center gap-2 min-w-0">
        <span className={cx('inline-flex items-center justify-center w-7 h-7 rounded-lg shrink-0', t.ikon)}>
          <Ikon className="w-3.5 h-3.5" aria-hidden />
        </span>
        <span className="text-xs font-semibold text-fg-2 truncate">{e}</span>
      </span>
      <span className={cx('mt-2 text-xl font-bold tabular-nums tracking-tight leading-none', t.yazi)}>{deger}</span>
      <span className="mt-1 text-xs text-muted truncate min-h-[1rem]">{alt}</span>
      {oran != null && (
        <span className="mt-2 block h-1.5 rounded-full bg-surface/80 overflow-hidden" aria-hidden>
          <span className={cx('block h-full w-full origin-left rounded-full transition-transform duration-500', t.ikon.split(' ')[0])} style={{ transform: `scaleX(${Math.max(0, Math.min(1, oran)).toFixed(3)})` }} />
        </span>
      )}
    </Etiket>
  );
};

export type DosyaSekme = 'ozet' | 'plan' | 'soru' | 'deneme' | 'kazanim' | 'odev' | 'devam' | 'kocluk'; // Aşama 535: kazanim

export const DosyaKutulari: React.FC<{ d: KoclukDosya; onSekme: (s: DosyaSekme) => void }> = ({ d, onSekme }) => {
  const p = dosyaPlanOzeti(d.plan);
  const hedef = haftaHedefi(d.hedefler);
  const cozulen = d.soru ? aralikSoru(d.soru.gunler, d.bas, d.bit) : 0;
  const son = d.denemeler.find((x) => x.net != null) || null;
  const onceki = son ? d.denemeler.slice(d.denemeler.indexOf(son) + 1).find((x) => x.net != null) || null : null;
  const fark = son && onceki && son.net != null && onceki.net != null ? Math.round((son.net - onceki.net) * 100) / 100 : null;
  const odevler = d.odevler.map((o) => odevDurumu(o, d.bugun));
  // Aşama 709 (B16-03): "yapmadı" ve "eksik" ayrı sayılır (Gelmedi derse gelmeme, ödev sonucu sayılmaz)
  const yapmadi = odevler.filter((x) => x === 'yapmadi' || x === 'getirmedi').length;
  const eksik = odevler.filter((x) => x === 'eksik').length;
  const bekliyor = odevler.filter((x) => x === 'bekliyor').length;
  const gelmedi = d.devam?.son30.gelmedi ?? 0;
  const kutular: React.ReactNode[] = [];
  if (d.plan_acik)
    kutular.push(
      <Kutu key="plan" ton={!p.toplam ? 'neutral' : p.oran >= 80 ? 'success' : p.oran >= 50 ? 'brand' : 'warning'} Ikon={ListChecks} e="Bu hafta plan"
        deger={p.toplam ? `%${p.oran}` : '—'} alt={p.toplam ? `${p.yapilan}/${p.toplam} görev yapıldı` : 'Bu hafta görev yok'} oran={p.toplam ? p.oran / 100 : null} onClick={() => onSekme('plan')} />,
    );
  if (d.soru_acik)
    kutular.push(
      <Kutu key="soru" ton={hedef ? (cozulen >= hedef ? 'success' : 'info') : 'info'} Ikon={Target} e="Haftanın sorusu"
        deger={cozulen} alt={hedef ? `hedef ${hedef} soru` : 'hedef yok'} oran={hedef ? cozulen / hedef : null} onClick={() => onSekme('soru')} />,
    );
  if (d.deneme_acik)
    kutular.push(
      <Kutu key="deneme" ton={fark == null ? 'brand' : fark >= 0 ? 'success' : 'danger'} Ikon={fark != null && fark < 0 ? TrendingDown : TrendingUp} e="Son deneme"
        deger={son ? `${netYaz(son.net)} net` : '—'} alt={son ? (fark == null ? `${puanYaz(son.puan)} puan` : `${fark > 0 ? '+' : ''}${netYaz(fark)} net · ${puanYaz(son.puan)} puan`) : 'Deneme yok'} onClick={() => onSekme('deneme')} />,
    );
  if (d.odev_acik)
    kutular.push(
      <Kutu key="odev" ton={yapmadi || eksik ? 'warning' : 'success'} Ikon={ClipboardList} e="Ödevler"
        deger={yapmadi ? `${yapmadi} yapmadı` : eksik ? `${eksik} eksik` : d.odevler.length ? 'Tamam' : '—'}
        alt={`${yapmadi && eksik ? `${eksik} eksik · ` : ''}${bekliyor} bekliyor · son 30 gün`} onClick={() => onSekme('odev')} />,
    );
  if (d.devam_acik && d.devam)
    kutular.push(
      <Kutu key="devam" ton={gelmedi ? 'danger' : 'success'} Ikon={UserX} e="Devamsızlık"
        deger={gelmedi ? `${gelmedi} ders` : 'Yok'} alt={`son 30 gün · yılda ${d.devam.yil.gelmedi} ders`} onClick={() => onSekme('devam')} />,
    );
  if (!kutular.length) return null;
  // telefonda tek kalan son kutu iki sütunu kaplar (boşluk kalmasın)
  return (
    <div className={cx('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 items-stretch', kutular.length % 2 === 1 && '[&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1')}>
      {kutular}
    </div>
  );
};

// ---------------------------------------------------------------- Plan
export const PlanSekmesi: React.FC<{ d: KoclukDosya; bekle: boolean; onHafta: (yon: -1 | 1 | 0) => void }> = ({ d, bekle, onHafta }) => {
  const gunler = useMemo(() => planGunleri(d), [d]);
  const p = dosyaPlanOzeti(d.plan);
  const hedef = haftaHedefi(d.hedefler);
  const cozulen = d.soru ? aralikSoru(d.soru.gunler, d.bas, d.bit) : null;
  const buHafta = d.bugun >= d.bas && d.bugun <= d.bit;
  return (
    <section aria-label="Haftalık plan">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5">
          <button type="button" className="ui-btn-mini" onClick={() => onHafta(-1)} disabled={bekle} aria-label="Önceki hafta" title="Önceki hafta">
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
          </button>
          <span className="text-sm font-semibold text-fg tabular-nums px-1">
            {kisaTarih(d.bas)} – {kisaTarih(d.bit)}
          </span>
          <button type="button" className="ui-btn-mini" onClick={() => onHafta(1)} disabled={bekle} aria-label="Sonraki hafta" title="Sonraki hafta">
            <ChevronRight className="w-3.5 h-3.5" aria-hidden />
          </button>
          {!buHafta && (
            <button type="button" className="ui-link text-xs ml-1" onClick={() => onHafta(0)} disabled={bekle}>
              Bu hafta
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="ui-chip ui-chip-brand tabular-nums">{p.yapilan}/{p.toplam} görev</span>
          {p.soru > 0 && <span className="ui-chip ui-chip-info tabular-nums">{p.soru} soru planlı</span>}
          {hedef != null && <span className={cx('ui-chip tabular-nums', cozulen != null && cozulen >= hedef ? 'ui-chip-success' : 'ui-chip-neutral')}>{cozulen ?? 0}/{hedef} hedef</span>}
        </div>
      </div>
      {!p.toplam ? (
        <Bos>Bu tarihlerde plan görevi yok.</Bos>
      ) : (
        <div className={cx('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2 transition-opacity', bekle && 'opacity-60')}>
          {gunler.map((g) => {
            const bugun = g.tarih === d.bugun;
            const tamam = g.gorevler.length > 0 && g.gorevler.every((x) => x.yapildi);
            return (
              <div key={g.tarih} className={cx('flex flex-col min-w-0 rounded-xl border p-2', bugun ? 'border-brand/50 bg-brand-soft/40 ring-1 ring-brand/20' : 'border-line bg-surface')}>
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className={cx('text-xs font-semibold truncate', bugun ? 'text-brand-fg' : 'text-fg-2')}>{gunAdi(g.tarih)}</span>
                  <span className="text-xs text-muted tabular-nums shrink-0">{kisaTarih(g.tarih)}</span>
                </div>
                {g.gorevler.length === 0 ? (
                  <span className="text-xs text-subtle">—</span>
                ) : (
                  <ul className="space-y-1">
                    {g.gorevler.map((x) => (
                      <li key={x.id} className={cx('flex items-start gap-1.5 rounded-lg px-1.5 py-1 text-xs', x.yapildi ? 'bg-success-soft/70' : 'bg-surface-2/70')}>
                        <span className={cx('mt-0.5 inline-flex items-center justify-center w-3.5 h-3.5 rounded-full shrink-0', x.yapildi ? 'bg-success text-white' : 'border border-line-strong')} aria-label={x.yapildi ? 'Yapıldı' : 'Yapılmadı'}>
                          {x.yapildi && <Check className="w-2.5 h-2.5" aria-hidden />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-fg truncate" title={x.ders}>{x.ders}</span>
                          {(x.kitap || x.not) && <span className="block text-muted truncate" title={[x.kitap, x.not].filter(Boolean).join(' · ')}>{[x.kitap, x.not].filter(Boolean).join(' · ')}</span>}
                          {(x.soru || x.yazan) && <span className="block text-subtle truncate">{[x.soru ? `${x.soru} soru` : '', x.yazan || ''].filter(Boolean).join(' · ')}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {tamam && <span className="mt-1.5 text-xs font-semibold text-success-fg">Gün tamam</span>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

// ---------------------------------------------------------------- Soru
export const SoruSekmesi: React.FC<{ d: KoclukDosya }> = ({ d }) => {
  const seri = useMemo(() => (d.soru ? soruSerisi(d.soru.gunler, d.bugun) : []), [d]);
  if (!d.soru) return <Bos>Soru kaydı okunamadı.</Bos>;
  const toplam = seri.reduce((a, g) => a + g.s, 0);
  const dogru = seri.reduce((a, g) => a + g.d, 0);
  const yanlis = seri.reduce((a, g) => a + g.y, 0);
  const bos = seri.reduce((a, g) => a + g.b, 0);
  const azami = Math.max(1, ...seri.map((g) => g.s));
  const dersAzami = Math.max(1, ...d.soru.dersler.map((x) => x.s));
  const gunSayisi = seri.filter((g) => g.s > 0).length;
  return (
    <div className="space-y-5">
      <section aria-label="Son 28 gün">
        <Baslik sag={<span className="text-xs text-muted tabular-nums">{gunSayisi}/28 gün çalıştı</span>}>Son 28 gün</Baslik>
        <div className="flex flex-wrap items-end gap-x-5 gap-y-1 mb-3">
          <p className="text-3xl font-bold tabular-nums tracking-tight text-fg leading-none">{toplam}<span className="text-xs font-normal text-muted"> soru</span></p>
          <p className="text-xs tabular-nums">
            <span className="text-success-fg font-semibold">{dogru} doğru</span> · <span className="text-danger-fg font-semibold">{yanlis} yanlış</span> · <span className="text-muted">{bos} boş</span>
          </p>
        </div>
        <div className="flex items-end gap-[3px] h-28 rounded-xl border border-line bg-surface-2/40 px-2 pt-2" role="img" aria-label={`Son 28 günde günlük soru sayısı, toplam ${toplam}`}>
          {seri.map((g) => {
            const plan = g.t >= d.bas && g.t <= d.bit;
            return (
              <span key={g.t} className="flex-1 h-full flex flex-col justify-end min-w-0" title={`${kisaTarih(g.t)} ${gunAdi(g.t)}: ${g.s} soru`}>
                <span
                  className={cx('block w-full rounded-t-[3px] transition-[height] duration-500', g.t === d.bugun ? 'bg-brand' : plan ? 'bg-brand/70' : 'bg-brand/30', g.s === 0 && 'bg-line')}
                  style={{ height: `${g.s ? Math.max(6, Math.round((g.s / azami) * 100)) : 3}%` }}
                />
              </span>
            );
          })}
        </div>
        <p className="mt-1 text-xs text-muted">Koyu çubuklar plan haftası; en sağdaki bugün.</p>
      </section>
      <section aria-label="Derslere göre">
        <Baslik>Derslere göre · 28 gün</Baslik>
        {!d.soru.dersler.length ? (
          <Bos>Ders bazında soru kaydı yok.</Bos>
        ) : (
          <ul className="space-y-2">
            {d.soru.dersler.map((x) => {
              const isaretli = x.d + x.y + x.b;
              return (
                <li key={x.ders} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-xs">
                  <span className="font-semibold text-fg truncate" title={x.ders}>{x.ders}</span>
                  <span className="block h-2.5 rounded-full bg-surface-3 overflow-hidden" aria-hidden>
                    <span className="flex h-full origin-left" style={{ width: `${Math.max(4, Math.round((x.s / dersAzami) * 100))}%` }}>
                      {isaretli > 0 ? (
                        <>
                          <span className="h-full bg-success" style={{ width: `${(x.d / x.s) * 100}%` }} />
                          <span className="h-full bg-danger" style={{ width: `${(x.y / x.s) * 100}%` }} />
                          <span className="h-full bg-line-strong" style={{ width: `${(x.b / x.s) * 100}%` }} />
                          <span className="h-full bg-brand/40 flex-1" />
                        </>
                      ) : (
                        <span className="h-full bg-brand/60 flex-1" />
                      )}
                    </span>
                  </span>
                  <span className="tabular-nums text-fg-2 font-semibold w-12 text-right">{x.s}</span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted">
          <span className="inline-block w-2 h-2 rounded-full bg-success align-middle" /> doğru <span className="inline-block w-2 h-2 rounded-full bg-danger align-middle ml-2" /> yanlış{' '}
          <span className="inline-block w-2 h-2 rounded-full bg-line-strong align-middle ml-2" /> boş <span className="inline-block w-2 h-2 rounded-full bg-brand/50 align-middle ml-2" /> işaretlenmemiş
        </p>
      </section>
    </div>
  );
};

// ---------------------------------------------------------------- Deneme
export const DenemeSekmesi: React.FC<{ d: KoclukDosya }> = ({ d }) => {
  if (!d.denemeler.length) return <Bos>Görünen deneme sonucu yok.</Bos>;
  return (
    <ul className="space-y-2.5">
      {d.denemeler.map((x, i) => {
        const onceki = d.denemeler.slice(i + 1).find((y) => y.net != null) || null;
        const fark = x.net != null && onceki?.net != null ? Math.round((x.net - onceki.net) * 100) / 100 : null;
        return (
          <li key={x.id} className="rounded-2xl border border-line bg-surface p-3">
            <div className="flex items-start gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-fg truncate" title={x.ad}>{x.ad}</span>
                <span className="block text-xs text-muted">
                  {[kisaTarih(x.tarih), x.sira?.overall ? `kurum ${x.sira.overall}/${x.sira.overallCount}` : '', x.sira?.cls ? `sınıf ${x.sira.cls}/${x.sira.clsCount}` : ''].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="text-right tabular-nums shrink-0">
                <span className="block text-lg font-bold text-fg leading-tight">{netYaz(x.net)} <span className="text-xs font-normal text-muted">net</span></span>
                <span className="block text-xs text-muted">
                  {puanYaz(x.puan)} puan
                  {fark != null && <span className={cx('ml-1.5 font-semibold', fark > 0 ? 'text-success-fg' : fark < 0 ? 'text-danger-fg' : 'text-muted')}>{fark > 0 ? '+' : ''}{netYaz(fark)}</span>}
                </span>
              </span>
            </div>
            {x.dersler.length > 0 && (
              <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                {x.dersler.map((s) => {
                  const toplam = (s.d || 0) + (s.y || 0) + (s.b || 0);
                  const oran = toplam ? (s.d || 0) / toplam : 0;
                  return (
                    <span key={s.key} className="rounded-lg bg-surface-2/70 px-2 py-1.5 min-w-0" title={`${s.ad}: ${s.d ?? 0} doğru, ${s.y ?? 0} yanlış, ${s.b ?? 0} boş`}>
                      <span className="flex items-baseline justify-between gap-1">
                        <span className="text-xs text-fg-2 truncate">{s.ad}</span>
                        <span className="text-xs font-bold tabular-nums text-fg">{netYaz(s.net)}</span>
                      </span>
                      <span className="mt-1 block h-1 rounded-full bg-surface-3 overflow-hidden" aria-hidden>
                        <span className={cx('block h-full w-full origin-left rounded-full', oran >= 0.75 ? 'bg-success' : oran >= 0.5 ? 'bg-brand' : 'bg-warning')} style={{ transform: `scaleX(${oran.toFixed(3)})` }} />
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

// ---------------------------------------------------------------- Ödev ve etüt
const ODEV_TON: Record<OdevDurumu, string> = { yapti: 'ui-chip-success', teslim: 'ui-chip-info', bekliyor: 'ui-chip-neutral', eksik: 'ui-chip-warning', yapmadi: 'ui-chip-danger', getirmedi: 'ui-chip-danger', gelmedi: 'ui-chip-neutral', izinli: 'ui-chip-neutral' };
const ETUT_TON: Record<string, string> = { present: 'ui-chip-success', absent: 'ui-chip-danger', late: 'ui-chip-warning', excused: 'ui-chip-neutral' };

export const OdevEtutSekmesi: React.FC<{ d: KoclukDosya }> = ({ d }) => (
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
    {d.odev_acik && (
      <section aria-label="Ödevler">
        <Baslik sag={<span className="text-xs text-muted">son 30 gün ve ileri</span>}>Ödevler</Baslik>
        {!d.odevler.length ? (
          <Bos>Ödev yok.</Bos>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
            {d.odevler.map((o) => {
              const du = odevDurumu(o, d.bugun);
              return (
                <li key={o.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                  <BookOpen className="w-3.5 h-3.5 text-subtle shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-fg truncate" title={o.baslik}>{o.baslik}</span>
                    <span className="block text-muted truncate">{[o.ders, o.ogretmen, `son ${kisaTarih(o.son)}`].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className={cx('ui-chip shrink-0', ODEV_TON[du])}>{ODEV_DURUM_ADI[du]}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    )}
    {d.etut_acik && (
      <section aria-label="Etütler">
        <Baslik sag={<span className="text-xs text-muted">son 30 gün ve 14 gün ileri</span>}>Etütler</Baslik>
        {!d.etutler.length ? (
          <Bos>Etüt yok.</Bos>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
            {d.etutler.map((e) => {
              const ileri = e.tarih > d.bugun;
              return (
                <li key={e.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                  <GraduationCap className="w-3.5 h-3.5 text-subtle shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-fg truncate" title={[e.ders, e.konu].filter(Boolean).join(' · ')}>{[e.ders, e.konu].filter(Boolean).join(' · ')}</span>
                    <span className="block text-muted truncate">{[`${kisaTarih(e.tarih)} ${e.saat || ''}`.trim(), e.ogretmen].filter(Boolean).join(' · ')}</span>
                  </span>
                  {e.durum ? (
                    <span className={cx('ui-chip shrink-0', ETUT_TON[e.durum] || 'ui-chip-neutral')}>{YOKLAMA_ADI[e.durum] || e.durum}</span>
                  ) : (
                    <span className="ui-chip ui-chip-neutral shrink-0">{ileri ? 'Yaklaşan' : 'Yoklama yok'}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    )}
  </div>
);

// ---------------------------------------------------------------- Devamsızlık
export const DevamSekmesi: React.FC<{ d: KoclukDosya }> = ({ d }) => {
  const v = d.devam;
  if (!v) return <Bos>Ders yoklaması bilgisi yok.</Bos>;
  const kutular: Array<{ e: string; n: number; ton: Ton; Ikon: typeof UserX }> = [
    { e: 'Gelmedi', n: v.son30.gelmedi, ton: v.son30.gelmedi ? 'danger' : 'neutral', Ikon: UserX },
    { e: 'Geç geldi', n: v.son30.gec, ton: v.son30.gec ? 'warning' : 'neutral', Ikon: Clock },
    { e: 'İzinli', n: v.son30.izinli, ton: 'neutral', Ikon: CalendarCheck },
    { e: 'Alınan ders', n: v.son30.ders, ton: 'info', Ikon: CalendarDays },
  ];
  return (
    <div className="space-y-4">
      <section aria-label="Son 30 gün">
        <Baslik sag={<span className="text-xs text-muted tabular-nums">Bu yıl: {v.yil.gelmedi} gelmedi · {v.yil.gec} geç · {v.yil.ders} ders</span>}>Son 30 gün</Baslik>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {kutular.map((k) => (
            <Kutu key={k.e} ton={k.ton} Ikon={k.Ikon} e={k.e} deger={k.n} alt="ders saati" />
          ))}
        </div>
      </section>
      <section aria-label="Kayıtlar">
        <Baslik>Gelmediği ve geç kaldığı dersler</Baslik>
        {!v.kayitlar.length ? (
          <Bos>Son 30 günde devamsızlık yok.</Bos>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
            {v.kayitlar.map((k, i) => (
              <li key={`${k.tarih}-${k.sira}-${i}`} className="flex items-center gap-3 px-3 py-2 text-xs">
                <span className="w-16 shrink-0 tabular-nums text-muted">{kisaTarih(k.tarih)}</span>
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-semibold text-fg">{k.ders}</span> <span className="text-muted">· {k.sira}. ders · {gunAdi(k.tarih)}</span>
                </span>
                <span className={cx('ui-chip shrink-0', ETUT_TON[k.durum] || 'ui-chip-neutral')}>{YOKLAMA_ADI[k.durum] || k.durum}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
