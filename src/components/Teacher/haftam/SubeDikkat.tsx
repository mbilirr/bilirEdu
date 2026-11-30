// ============================================================================
// Aşama 432: Haftam › SINIFLARA GÖRE DİKKAT — öğretmenin her şubesi için konuyla ilgili deneme başarısı (karnelerle aynı
// hesap), dört seviyeli dağılım ve tek öneri cümlesi. Aynı sıradaki kartlar eşit boy; liste büyümez (öğrenci adı yok).
// ============================================================================
import React from 'react';
import { cx } from '../../ui/kit';
import type { Ders } from '../../../lib/dersPlani/okuyucu';
import { subeOnerisi } from '../../../lib/dersPlani/rehber';
import { KAPSAM_YAZI, type IlgiSonuc } from '../../../lib/dersPlani/denemeIlgi';

const SEVIYE_RENK = { kritik: 'bg-danger', etut: 'bg-warning', tekrar: 'bg-info', iyi: 'bg-success' } as const;

export const SubeDikkat: React.FC<{
  sonuc: IlgiSonuc;
  subeler: Array<{ id: string; ad: string }>;
  secili: string;
  ders: Ders;
  onSec: (id: string) => void;
}> = ({ sonuc, subeler, secili, ders, onSec }) => (
  <section className="space-y-2" id="haftam-subeler">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-base font-semibold text-fg">Sınıflara göre dikkat</h2>
      <span className="text-xs text-muted" title={sonuc.sinavlar.map((s) => s.name).join(' · ')}>
        Son {sonuc.sinavlar.length} deneme · {KAPSAM_YAZI[sonuc.kapsam]}
      </span>
    </div>
    <div className={cx('grid gap-3', subeler.length > 2 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2')}>
      {subeler.map((s) => {
        const d = sonuc.subeler[s.id];
        const o = subeOnerisi(d?.ort ?? null, ders);
        const top = d ? d.dagilim.kritik + d.dagilim.etut + d.dagilim.tekrar + d.dagilim.iyi : 0;
        const zemin = !d || d.ort == null ? '' : d.ort < 50 ? 'border-t-danger bg-danger-soft/30' : d.ort < 70 ? 'border-t-warning bg-warning-soft/30' : 'border-t-success bg-success-soft/30';
        return (
          <div key={s.id} className={cx('ui-card ui-card-pad flex flex-col gap-2.5 h-full border-t-[3px]', zemin || 'border-t-line', s.id === secili && 'ring-1 ring-brand/40')}>
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-bold text-fg">{s.ad}</span>
              <span className={cx('text-2xl font-bold tabular-nums tracking-tight', !d || d.ort == null ? 'text-subtle' : d.ort < 50 ? 'text-danger-fg' : d.ort < 70 ? 'text-warning-fg' : 'text-success-fg')}>
                {d?.ort != null ? `%${d.ort}` : '—'}
              </span>
            </div>
            {d && top > 0 ? (
              <>
                <div
                  className="flex h-1.5 rounded-full overflow-hidden gap-px"
                  aria-label={`Kritik ${d.dagilim.kritik}, takviye ${d.dagilim.etut}, tekrar ${d.dagilim.tekrar}, iyi ${d.dagilim.iyi}`}
                >
                  {(['kritik', 'etut', 'tekrar', 'iyi'] as const).map((k) => (
                    <span key={k} className={SEVIYE_RENK[k]} style={{ width: `${(d.dagilim[k] / top) * 100}%` }} />
                  ))}
                </div>
                <div className="flex justify-between text-2xs text-muted tabular-nums">
                  <span>
                    Kritik {d.dagilim.kritik} · Takviye {d.dagilim.etut}
                  </span>
                  <span>{d.ogrenci} öğrenci</span>
                </div>
              </>
            ) : (
              <p className="text-2xs text-muted">Bu şubede ilgili deneme sonucu yok.</p>
            )}
            <p className="text-xs text-fg-2 leading-snug">
              <b className="text-fg">{o.baslik}:</b> {o.metin}
            </p>
            <div className="mt-auto pt-1">
              {s.id !== secili && (
                <button type="button" className="ui-link text-xs" onClick={() => onSec(s.id)}>
                  Bu şubeye geç
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  </section>
);

export default SubeDikkat;
