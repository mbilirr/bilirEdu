// ============================================================================
// Aşama 641: AKADEMİK TAKVİM › AY GÖRÜNÜMÜ (ızgara)
// Liste görünümünün yanında; aynı süzgeçten geçen etkinlikler ay ızgarasında. Hafta Pazartesi başlar.
//  · Bilgisayar: günde en çok 3 etkinlik şeridi + "+N daha"; telefon (<640 px): yalnız renk noktası.
//  · Renk: öğrenci etkinliği lacivert, veli etkinliği kehribar, okul dışı camgöbeği (token; ham renk yok).
//  · Kurumun ders programı tatil günleri (kurum_ders_tatil, Aşama 231) gri zeminle; yeni veri girişi yok.
//  · "Ay içinde" etkinlik hiçbir güne yazılmaz (gundeMi); sayfa onları ızgaranın altında ayrı gösterir.
// Güne basınca o günün etkinlikleri sayfada ızgaranın altında açılır.
// ============================================================================
import React, { useMemo } from 'react';
import { cx } from '../../ui/kit';
import { AY_ADLARI, baslik, gunEkle, gundeMi, tarihYaz, type AktEtkinlik } from '../../../services/akademikTakvimService';

const GUNLER = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'] as const;

/** Etkinliğin ızgaradaki rengi: veli > okul dışı > öğrenci */
export const etkinlikTonu = (g: Pick<AktEtkinlik, 'kapsam' | 'yer'>): 'veli' | 'dis' | 'ogrenci' => (g.kapsam === 'veli' ? 'veli' : g.yer === 'dis' ? 'dis' : 'ogrenci');
const SERIT: Record<ReturnType<typeof etkinlikTonu>, string> = {
  ogrenci: 'bg-brand-soft text-brand-fg border-brand',
  veli: 'bg-warning-soft text-warning-fg border-warning',
  dis: 'bg-info-soft text-info-fg border-info',
};
export const NOKTA: Record<ReturnType<typeof etkinlikTonu>, string> = { ogrenci: 'bg-brand', veli: 'bg-warning', dis: 'bg-info' };

export const AyIzgarasi: React.FC<{
  yil: number; // takvim yılı (ör. 2026)
  ay: number; // 1–12
  etkinlikler: AktEtkinlik[];
  tatiller: Map<string, string>;
  bugunS: string;
  seciliGun: string;
  onGun: (gun: string) => void;
  /** Aşama 723: iptal edilmiş etkinliklerin anahtarları (üstü çizili, soluk) */
  iptal?: Set<string>;
}> = ({ yil, ay, etkinlikler, tatiller, bugunS, seciliGun, onGun, iptal }) => {
  const gunler = useMemo(() => {
    const ilk = new Date(yil, ay - 1, 1);
    const bas = gunEkle(ilk, -((ilk.getDay() + 6) % 7));
    const son = new Date(yil, ay, 0);
    const hucre = Math.ceil(((ilk.getDay() + 6) % 7) + son.getDate()) <= 35 ? 35 : 42;
    const gunluk = etkinlikler.filter((g) => !g.ayIcinde);
    return Array.from({ length: hucre }, (_, i) => {
      const d = gunEkle(bas, i);
      const s = tarihYaz(d);
      return { d, s, ayda: d.getMonth() === ay - 1, liste: gunluk.filter((g) => gundeMi(g, s)) };
    });
  }, [yil, ay, etkinlikler]);

  return (
    <div className="grid grid-cols-7" role="grid" aria-label={`${AY_ADLARI[ay - 1]} ${yil}`}>
      {GUNLER.map((g) => (
        <div key={g} role="columnheader" className="px-1.5 sm:px-2 py-2 text-2xs font-bold uppercase tracking-wider text-muted border-b border-line text-center sm:text-left">
          {g}
        </div>
      ))}
      {gunler.map(({ d, s, ayda, liste }, i) => {
        const tatil = tatiller.get(s);
        const bugunMu = s === bugunS;
        const secili = s === seciliGun;
        return (
          <button
            data-serbest="takvim hücresi"
            key={s}
            type="button"
            role="gridcell"
            aria-selected={secili}
            aria-label={`${d.getDate()} ${AY_ADLARI[d.getMonth()]}${tatil ? `, tatil: ${tatil}` : ''}, ${liste.length ? `${liste.length} etkinlik` : 'etkinlik yok'}`}
            onClick={() => onGun(s)}
            className={cx(
              'relative min-w-0 min-h-13 sm:min-h-26 p-1 sm:p-1.5 flex flex-col items-center sm:items-stretch gap-0.5 text-left border-line border-b transition-colors cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand',
              (i + 1) % 7 !== 0 && 'border-r',
              !ayda ? 'bg-canvas' : tatil ? 'bg-surface-2' : 'bg-surface',
              'hover:bg-surface-2',
              secili && 'ring-2 ring-inset ring-brand'
            )}
          >
            <span
              className={cx(
                'w-6 h-6 shrink-0 grid place-items-center rounded-full text-xs font-bold tabular-nums',
                bugunMu ? 'bg-brand text-white' : ayda ? 'text-fg' : 'text-subtle'
              )}
            >
              {d.getDate()}
            </span>
            {tatil && (
              <span className="hidden sm:block text-2xs font-semibold text-muted truncate" title={tatil}>
                {tatil}
              </span>
            )}
            <span className="hidden sm:flex flex-col gap-0.5 min-w-0">
              {liste.slice(0, 3).map((g) => (
                <span
                  key={g.key}
                  title={iptal?.has(g.key) ? `${baslik(g.ad)} (iptal edildi)` : baslik(g.ad)}
                  className={cx('block truncate rounded-lg border-l-[3px] px-1.5 py-px text-2xs font-semibold', SERIT[etkinlikTonu(g)], iptal?.has(g.key) && 'line-through opacity-60')}
                >
                  {baslik(g.ad)}
                </span>
              ))}
              {liste.length > 3 && <span className="px-1 text-2xs font-semibold text-muted">+{liste.length - 3} daha</span>}
            </span>
            {liste.length > 0 && (
              <span className="flex sm:hidden gap-0.5" aria-hidden="true">
                {liste.slice(0, 3).map((g) => (
                  <span key={g.key} className={cx('w-1.5 h-1.5 rounded-full', NOKTA[etkinlikTonu(g)])} />
                ))}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
