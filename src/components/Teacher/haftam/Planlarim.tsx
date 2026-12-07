// Aşama 618: genişlik animasyonu kaldırıldı ve transition-all → transition (animasyonda yalnız transform/opacity/renk)
// ============================================================================
// Aşama 430: Haftam › PLANLARIM — öğretmenin planları yan yana kayan kare kartlar (hafta, ders, konu, kazanım);
// altında "Bu hafta" kartları (şube şube işlenen ders + Haftaya başla / Derse başla).
// Liste yalnız özet okur; tam plan karta dokununca iner. Açılışta bu haftanın kartı görünür yere gelir.
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, Play, Presentation, Target, Upload } from 'lucide-react';
import { EmptyState, Segmented, cx } from '../../ui/kit';
import { gunEkle, haftaYazi, isoGun, pazartesi, planDurumu, tarihAraligiYazi, type PlanDurumu } from '../../../lib/dersPlani/hafta';
import { haftamIlerleme, type HaftamBenim, type HaftamPlanSatir, type SubeIlerleme } from '../../../services/haftamService';
import { lazyNamed } from '../../../lib/lazyLoad';
import { BTN, dersRengi } from './parcalar';

const PlansizDers = lazyNamed<React.ComponentProps<typeof import('./PlansizDers').PlansizDers>>(() => import('./PlansizDers'), 'PlansizDers'); // Aşama 495

const PlanKarti: React.FC<{ k: HaftamPlanSatir; yilBas: string; durum: PlanDurumu; onAc: (derste?: boolean) => void }> = ({ k, yilBas, durum, onAc }) => {
  const kodlar = k.ozet.ciktilar?.filter((c) => c.kod).slice(0, 2) || [];
  return (
    <article
      data-durum={durum}
      style={dersRengi(k.ders)}
      className={cx(
        'group relative overflow-hidden snap-start shrink-0 w-[11.5rem] h-[11.5rem] sm:w-48 sm:h-48 rounded-2xl border p-3 flex flex-col transition-[transform,box-shadow] duration-300 ease-[var(--out)] hover:-translate-y-0.5 hover:shadow-pop',
        durum === 'bu' ? 'hf-ders-zemin hf-ders-cerceve border-2' : durum === 'bitti' ? 'border-line bg-surface-2/60' : 'border-line bg-surface'
      )}
    >
      <span className={cx('hf-ders-serit absolute inset-x-0 top-0 h-1.5', durum === 'bitti' && 'opacity-50')} aria-hidden="true" />
      <button type="button" className="block absolute inset-0 w-full rounded-2xl focus-visible:outline-2 focus-visible:outline-brand" aria-label={`${haftaYazi(yilBas, k.hafta_bas, k.hafta_bit)} planını aç: ${k.ozet.kisa || k.ders}`} onClick={() => onAc()} />
      <div className="flex items-center justify-between gap-1">
        <span className={cx('ui-chip !px-1.5', durum === 'bu' ? 'ui-chip-brand' : 'ui-chip-neutral')}>{haftaYazi(yilBas, k.hafta_bas, k.hafta_bit)}</span>
        {durum === 'bitti' ? (
          <Check className="w-4 h-4 text-success-fg" aria-label="Geçti" />
        ) : durum === 'bu' ? (
          <span className="hf-ders-yazi text-3xs font-bold uppercase tracking-wider">Bu hafta</span>
        ) : (
          <span className="text-3xs text-subtle">{tarihAraligiYazi(k.hafta_bas, k.hafta_bit).split(' – ')[0]}</span>
        )}
      </div>
      <div className="mt-2 flex items-center gap-1 text-2xs text-muted min-w-0">
        <span className="truncate">
          {k.ders} · {k.sinif_duzeyi}. sınıf
        </span>
        {k.kaynak === 'kisisel' && <span className="ui-chip ui-chip-info !px-1.5 !py-0 !leading-4 shrink-0">Kendi planım</span>}
      </div>
      {k.ozet.tema && (
        <div className="text-2xs font-semibold text-fg-2 truncate" title={k.ozet.tema}>
          {k.ozet.tema}
        </div>
      )}
      <h3 className="mt-1 text-sm font-bold leading-snug text-fg line-clamp-3" title={k.ozet.ciktilar?.map((c) => c.ad).join(' · ')}>
        {k.ozet.kisa || k.dosya_adi}
      </h3>
      <div className="mt-auto flex flex-wrap items-center gap-1 text-3xs text-muted">
        {durum === 'bu' ? (
          <button type="button" className={cx(BTN, 'ui-btn-success relative z-10 w-full')} onClick={() => onAc()}>
            <Play className="w-3.5 h-3.5" />
            Haftaya başla
          </button>
        ) : (
          <>
            {kodlar.map((c) => (
              <span key={c.kod} className="tabular-nums">
                {c.kod}
              </span>
            ))}
            <span className="ml-auto tabular-nums">{k.ozet.dersSayisi} ders</span>
          </>
        )}
      </div>
    </article>
  );
};

/** Bu haftanın planı: kazanımlar, şube şube işlenen ders, sıradaki ders, iki düğme */
// Aşama 479: geciken = geçen haftadan kalan plan (üstte "kaldı" etiketi); ilk = kartı çizen üst bileşenin okuduğu ilerleme (ikinci okuma yok)
const BuHaftaKarti: React.FC<{ k: HaftamPlanSatir; benim: HaftamBenim; surum: number; onAc: (derste?: boolean) => void; geciken?: boolean; ilk?: SubeIlerleme[] }> = ({ k, benim, surum, onAc, geciken, ilk }) => {
  const [okunan, setIl] = useState<SubeIlerleme[] | null>(null);
  const il = ilk || okunan;
  useEffect(() => {
    if (ilk) return;
    let iptal = false;
    haftamIlerleme(k.ders, k.sinif_duzeyi, k.hafta_bas, k.hafta_bit)
      .then((l) => !iptal && setIl(l))
      .catch(() => !iptal && setIl([]));
    return () => {
      iptal = true;
    };
  }, [k.ders, k.sinif_duzeyi, k.hafta_bas, k.hafta_bit, surum]);
  const n = k.ozet.dersSayisi || 1;
  const gun = isoGun(benim.bugun);
  const bugunku = (il || []).find((x) => x.program.some((p) => p.gun === gun));
  const saat = bugunku?.program.find((p) => p.gun === gun);
  return (
    <section className="ui-card ui-card-pad flex flex-col gap-3 h-full relative overflow-hidden hf-ders-zemin" style={dersRengi(k.ders)}>
      <span className="hf-ders-serit absolute inset-x-0 top-0 h-1.5" aria-hidden="true" />
      <div className="min-w-0">
        <div className="hf-ders-yazi text-xs font-bold uppercase tracking-wider">
          {haftaYazi(benim.yil_bas, k.hafta_bas, k.hafta_bit)} · {tarihAraligiYazi(k.hafta_bas, k.hafta_bit)} · {k.ders} {k.sinif_duzeyi}
        </div>
        {geciken && <span className="ui-chip ui-chip-warning mt-1">Geçen haftadan kaldı</span>}
        <h3 className="mt-1 text-lg font-bold tracking-tight text-fg leading-snug">{k.ozet.kisa || k.dosya_adi}</h3>
      </div>
      <ul className="space-y-1">
        {(k.ozet.ciktilar || []).map((c) => (
          <li key={c.kod || c.ad} className="flex gap-2 text-xs min-w-0">
            {c.kod ? <span className="ui-chip ui-chip-brand shrink-0">{c.kod}</span> : <Target className="w-3.5 h-3.5 mt-0.5 text-brand shrink-0" aria-hidden="true" />}
            <span className="text-fg-2 truncate" title={c.ad}>
              {c.ad}
            </span>
          </li>
        ))}
      </ul>
      <div className="space-y-1.5 min-h-[1.5rem]">
        {il === null ? (
          <span className="block h-1.5 rounded-full bg-surface-2 iskelet" aria-hidden="true" />
        ) : il.length ? (
          il.map((s) => (
            <div key={s.id} className="grid grid-cols-[2.75rem_1fr_2.5rem] items-center gap-2 text-xs">
              <span className="font-semibold text-fg truncate">{s.ad}</span>
              <span className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                <span className="block h-full rounded-full bg-[var(--hf-ders)]" style={{ width: `${Math.min(100, (s.islenen / n) * 100)}%` }} />
              </span>
              <span className="text-right tabular-nums text-muted">
                {Math.min(s.islenen, n)}/{n}
              </span>
            </div>
          ))
        ) : (
          <p className="text-2xs text-muted">Şube ilerlemesi ders yoklamasından gelir.</p>
        )}
      </div>
      {saat && bugunku && (
        <div className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          <div className="text-muted">
            Bugün {bugunku.ad} · {saat.sira}. saat{saat.bas ? ` · ${saat.bas}` : ''}
          </div>
          <div className="font-semibold text-fg">Ders {Math.min(bugunku.islenen + 1, n)}</div>
        </div>
      )}
      <div className="mt-auto grid grid-cols-2 gap-2">
        <button type="button" className={cx(BTN, 'ui-btn-primary w-full')} onClick={() => onAc()}>
          <CalendarDays className="w-3.5 h-3.5" />
          Haftaya başla
        </button>
        <button type="button" className={cx(BTN, 'ui-btn-success w-full')} onClick={() => onAc(true)}>
          <Play className="w-3.5 h-3.5" />
          Derse başla
        </button>
      </div>
    </section>
  );
};

/** Aşama 479: geçen haftanın (son 2 haftanın) planında işlenmemiş ders kalan şube varsa "Bu hafta"da görünür; kalan yoksa hiçbir şey çizmez */
const KalanKarti: React.FC<{ k: HaftamPlanSatir; benim: HaftamBenim; surum: number; onAc: (derste?: boolean) => void }> = ({ k, benim, surum, onAc }) => {
  const [il, setIl] = useState<SubeIlerleme[] | null>(null);
  useEffect(() => {
    let iptal = false;
    haftamIlerleme(k.ders, k.sinif_duzeyi, k.hafta_bas, k.hafta_bit)
      .then((l) => !iptal && setIl(l))
      .catch(() => !iptal && setIl(null));
    return () => {
      iptal = true;
    };
  }, [k.ders, k.sinif_duzeyi, k.hafta_bas, k.hafta_bit, surum]);
  if (!il || !il.some((s) => s.islenen < (k.ozet.dersSayisi || 1))) return null;
  return <BuHaftaKarti k={k} benim={benim} surum={surum} onAc={onAc} geciken ilk={il} />;
};

export const Planlarim: React.FC<{
  planlar: HaftamPlanSatir[];
  benim: HaftamBenim;
  surum: number;
  onAc: (id: string, derste?: boolean) => void;
  onYukle: (() => void) | null;
}> = ({ planlar, benim, surum, onAc, onYukle }) => {
  const duzeyler = useMemo(() => [...new Set(planlar.map((k) => k.sinif_duzeyi))].sort((a, b) => a - b), [planlar]);
  const [sec, setSec] = useState<string>('hepsi');
  const [plansiz, setPlansiz] = useState(false); // Aşama 495
  const durumlar = useMemo(() => new Map(planlar.map((k) => [k.id, planDurumu(benim.bugun, k.hafta_bas, k.hafta_bit)])), [planlar, benim.bugun]);
  const sirali = useMemo(
    () =>
      planlar
        .filter((k) => sec === 'hepsi' || String(k.sinif_duzeyi) === sec)
        .sort((a, b) => (a.hafta_bas < b.hafta_bas ? -1 : a.hafta_bas > b.hafta_bas ? 1 : 0) || a.sinif_duzeyi - b.sinif_duzeyi || (a.kaynak === 'kisisel' ? -1 : 1)),
    [planlar, sec]
  );
  const buHafta = sirali.filter((k) => durumlar.get(k.id) === 'bu');
  // Aşama 479: geçen iki haftanın planları (kalan ders var mı kartın kendisi bakar)
  const gecmisSinir = gunEkle(pazartesi(benim.bugun), -14);
  const gecikenler = sirali.filter((k) => durumlar.get(k.id) === 'bitti' && k.hafta_bit >= gecmisSinir);
  const ray = useRef<HTMLDivElement>(null);
  const [kenar, setKenar] = useState({ sol: false, sag: false });
  const olc = () => {
    const el = ray.current;
    if (el) setKenar({ sol: el.scrollLeft > 4, sag: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  // açılışta bu haftanın (yoksa sıradaki haftanın) ilk kartı görünür yere gelir; sayfa kaymaz, yalnız ray kayar
  useEffect(() => {
    const el = ray.current;
    const kart = el?.querySelector<HTMLElement>('[data-durum="bu"]') || el?.querySelector<HTMLElement>('[data-durum="sirada"]');
    if (el && kart) el.scrollTo({ left: el.scrollLeft + kart.getBoundingClientRect().left - el.getBoundingClientRect().left - 16, behavior: 'instant' as ScrollBehavior });
    olc();
  }, [sec, sirali.length]);
  const kaydir = (y: 1 | -1) => ray.current?.scrollBy({ left: y * ray.current.clientWidth * 0.8, behavior: 'smooth' });
  const say = { bitti: 0, bu: 0, sirada: 0 };
  for (const k of sirali) say[durumlar.get(k.id) || 'sirada']++;

  return (
    <div className="space-y-5" id="haftam-planlarim">
      <section className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
        {/* Aşama 605: hiç plan yokken sıfır sayaçlar yazılmaz */}
        <p className="text-xs text-muted tabular-nums">
          {sirali.length > 0 && `${say.bitti} geçti · ${say.bu} bu hafta · ${say.sirada} sırada`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {duzeyler.length > 1 && (
            <Segmented size="sm" value={sec} onChange={setSec} items={[{ value: 'hepsi', label: 'Tümü' }, ...duzeyler.map((n) => ({ value: String(n), label: `${n}. sınıf` }))]} />
          )}
          {benim.dersler.length > 0 && (
            <button type="button" className={cx(BTN, 'ui-btn-secondary w-32')} onClick={() => setPlansiz(true)}>
              <Presentation className="w-3.5 h-3.5" />
              Plansız ders
            </button>
          )}
          {onYukle && sirali.length > 0 && (
            <button type="button" className={cx(BTN, 'ui-btn-secondary w-32')} onClick={onYukle}>
              <Upload className="w-3.5 h-3.5" />
              Kendi planım
            </button>
          )}
        </div>
      </section>

      {/* Aşama 605: hiç plan yokken tek boş durum (eskiden iki ayrı "plan yok" yazısı + ayrı yükle kutusu ve düğmesi vardı) */}
      {!sirali.length ? (
        <div className="ui-card">
          <EmptyState
            icon={CalendarCheck}
            title="Henüz plan yok"
            description={onYukle ? 'İdare haftalık ders planı gönderince burada görünür. Kendi planınızı Word dosyası olarak da yükleyebilirsiniz; haftası kendiliğinden bulunur.' : 'İdare haftalık ders planı gönderince burada görünür.'}
            action={
              onYukle ? (
                <button type="button" className={cx(BTN, 'ui-btn-primary w-32')} onClick={onYukle}>
                  <Upload className="w-3.5 h-3.5" />
                  Planımı yükle
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
      <>
      <div className="relative">
        <div
          ref={ray}
          onScroll={olc}
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-4 overscroll-x-contain px-4 -mx-4 py-2"
          style={{
            scrollbarWidth: 'none',
            maskImage: `linear-gradient(90deg, ${kenar.sol ? 'transparent' : '#000'} 0, #000 0.75rem, #000 calc(100% - 0.75rem), ${kenar.sag ? 'transparent' : '#000'} 100%)`,
          }}
          aria-label="Haftalık planlar"
        >
          {onYukle && (
            <button
              type="button"
              onClick={onYukle}
              className="snap-start shrink-0 w-[11.5rem] h-[11.5rem] sm:w-48 sm:h-48 rounded-2xl border border-dashed border-line-strong bg-surface/60 flex flex-col items-center justify-center gap-1.5 text-center px-4 text-muted hover:text-fg hover:bg-surface hover:border-brand/50 transition-colors"
            >
              <Upload className="w-5 h-5" />
              <span className="text-sm font-semibold">Kendi planımı yükle</span>
              <span className="text-2xs">Word dosyası; haftası kendiliğinden bulunur</span>
            </button>
          )}
          {sirali.map((k) => (
            <PlanKarti key={k.id} k={k} yilBas={benim.yil_bas} durum={durumlar.get(k.id) || 'sirada'} onAc={(d) => onAc(k.id, d)} />
          ))}
          {!sirali.length && (
            <div className="snap-start shrink-0 w-[min(22rem,80vw)] h-[11.5rem] sm:h-48 rounded-2xl border border-line bg-surface grid place-items-center text-center px-6 text-sm text-muted">
              Henüz plan yok. İdare plan gönderince burada görünür.
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label="Önceki planlar"
          onClick={() => kaydir(-1)}
          className={cx('ui-btn ui-btn-secondary ui-btn-icon !rounded-full absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 shadow-pop hidden md:inline-flex transition-opacity', !kenar.sol && 'opacity-0 pointer-events-none')}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Sonraki planlar"
          onClick={() => kaydir(1)}
          className={cx('ui-btn ui-btn-secondary ui-btn-icon !rounded-full absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 shadow-pop hidden md:inline-flex transition-opacity', !kenar.sag && 'opacity-0 pointer-events-none')}
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-fg">Bu hafta</h2>
          <span className="text-xs text-muted">{haftaYazi(benim.yil_bas, benim.bugun, benim.bugun)} · {tarihAraligiYazi(pazartesi(benim.bugun), gunEkle(pazartesi(benim.bugun), 4))}</span>
        </div>
        {buHafta.length > 0 || gecikenler.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {gecikenler.map((k) => (
              <KalanKarti key={k.id} k={k} benim={benim} surum={surum} onAc={(d) => onAc(k.id, d)} />
            ))}
            {buHafta.map((k) => (
              <BuHaftaKarti key={k.id} k={k} benim={benim} surum={surum} onAc={(d) => onAc(k.id, d)} />
            ))}
            {buHafta.length === 0 && <p className="text-xs text-muted md:col-span-2 xl:col-span-3">Bu haftaya ait plan yok; yukarıdaki kart geçen haftadan kalan derslerdir.</p>}
          </div>
        ) : (
          <div className="ui-card ui-card-pad text-center text-sm text-muted">Bu haftaya ait plan yok. İdare gönderince burada görünür{onYukle ? '; isterseniz kendi planınızı yükleyin' : ''}.</div>
        )}
      </section>
      </>
      )}
      {plansiz && <PlansizDers benim={benim} onClose={() => setPlansiz(false)} />}
    </div>
  );
};

export default Planlarim;
