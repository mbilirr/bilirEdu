// Aşama 490: Koçluk grupları › liste kartı. Aynı sıradaki kartlar eşit boy; alt satır (uyarı, koç) kartın dibinde sabit.
// Aşama 514/515: kartı kaplayan kapak deseni (GrupKapagi; koçun seçtiği ya da gruptan türeyen 6 hazır desen), yazılar açık renk, alt satır buzlu şerit.
import React from 'react';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { cx } from '../../ui/kit';
import { GrupKapagi } from './GrupKapagi';
import { duzeyOzetleri, duzeylerYazisi, farkYaz, farkYonu, kisaAd, netYaz, uyeYazisi, type KoclukGrup } from '../../../lib/kocluk';

const FarkRozeti: React.FC<{ fark: number | null }> = ({ fark }) => {
  const y = farkYonu(fark);
  if (y === 'yok') return <span className="text-xs text-white/50">–</span>;
  const Ikon = y === 'yukari' ? ArrowUp : y === 'asagi' ? ArrowDown : Minus;
  return (
    <span className={cx('inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums', y === 'yukari' ? 'text-emerald-300' : y === 'asagi' ? 'text-rose-300' : 'text-white/70')} title="Bir önceki denemeye göre değişim">
      <Ikon className="w-3 h-3" aria-hidden />
      {y === 'sabit' ? '0,0' : farkYaz(fark)}
    </span>
  );
};

export const GrupKarti = React.memo(function GrupKarti({ grup, kocGoster, onAc }: { grup: KoclukGrup; kocGoster: boolean; onAc: (id: string) => void }) {
  const duzeyler = duzeyOzetleri(grup);
  const alt = [duzeylerYazisi(duzeyler.map((d) => d.duzey)), uyeYazisi(grup.uye_sayisi)].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      id={`kocluk-grup-${grup.id}`}
      onClick={() => onAc(grup.id)}
      data-serbest="Tıklanan kart yüzeyi (liste kartı); düğme ailesi değil"
      className={cx(
        'group relative isolate overflow-hidden flex flex-col text-left h-full min-h-[13.5rem] min-w-0 p-4 rounded-2xl border border-line bg-surface-2 shadow-card cursor-pointer text-white',
        'transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-strong active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
        grup.arsiv_at && 'opacity-80 saturate-50',
      )}
    >
      <GrupKapagi grupId={grup.id} kapak={grup.kapak} />
      <h3 className="relative text-lg font-semibold tracking-tight truncate drop-shadow-sm" title={grup.ad}>{grup.ad}</h3>
      <p className="relative text-xs text-white/75 mt-0.5 truncate">{alt}</p>
      <div className="relative mt-3 mb-1 flex flex-col gap-1.5 min-h-[4.5rem] flex-1">
        {duzeyler.length === 0 ? (
          <p className="flex-1 grid place-items-center text-xs text-white/70 text-center">{grup.uye_sayisi ? 'Henüz yayımlanmış deneme yok' : 'Henüz öğrenci yok'}</p>
        ) : (
          duzeyler.map((d) => (
            <div key={d.duzey} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-white/75">{d.duzey}. sınıf <span className="text-white/50">· {d.n}</span></span>
              <span className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-semibold tabular-nums">{netYaz(d.son_ort)}<span className="text-xs font-normal text-white/70"> net</span></span>
                <FarkRozeti fark={d.fark} />
              </span>
            </div>
          ))
        )}
      </div>
      <div className="relative mt-auto -mx-1 -mb-1 px-3 py-2 rounded-xl bg-black/30 backdrop-blur-sm border border-white/10 flex items-center justify-between gap-2 text-xs text-white/75 min-w-0">
        <span className={cx('inline-flex items-center gap-1.5 font-semibold', grup.uyari_sayisi ? 'text-amber-300' : 'text-white/75')}>
          <span className={cx('w-1.5 h-1.5 rounded-full', grup.uyari_sayisi ? 'bg-amber-300' : 'bg-white/40')} aria-hidden />
          {grup.uyari_sayisi ? `${grup.uyari_sayisi} öğrencide uyarı` : 'Uyarı yok'}
        </span>
        {kocGoster && grup.koc_ad && <span className="truncate" title={`Koç: ${grup.koc_ad}`}>{kisaAd(grup.koc_ad)}</span>}
      </div>
    </button>
  );
});
