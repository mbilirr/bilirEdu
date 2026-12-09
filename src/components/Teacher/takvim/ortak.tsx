// Akademik takvim: sayfanın ortak yardımcıları ve kutu parçaları (Aşama 364, AkademikTakvim.tsx bölündü)
import React from 'react';
import { Check, Minus } from 'lucide-react';
import { cx } from '../../ui/kit';
import {
  AY_ADLARI,
  AY_KISA,
  GUN_KISA_PAZAR,
  gunAraligiYazi,
  gunEkle,
  sonGun,
  tarihCoz,
  tarihYaz,
  type AktKayit,
} from '../../../services/akademikTakvimService';

export const BTN = 'ui-btn ui-btn-sm h-8 justify-center';

// Aşama 327: birkaç gün süren etkinlikte kutuda gün aralığı ("15–19") ve gün sayısı; ay değişiyorsa ilk günün ayı
export const DtKutu: React.FC<{ tarih: string; bitis?: string; ayIcinde?: boolean; vurgu?: boolean }> = ({ tarih, bitis, ayIcinde, vurgu }) => {
  const d = tarihCoz(tarih);
  if (ayIcinde) {
    // Aşama 327: günü belli olmayan etkinlik: ay adı + "ay içi"
    return (
      <span
        className={cx('w-12 h-12 shrink-0 rounded-xl flex flex-col items-center justify-center leading-none border border-dashed', vurgu ? 'bg-brand-soft text-brand-fg border-brand' : 'bg-surface-2 text-fg border-line-strong')}
        title={`${AY_ADLARI[d.getMonth()]} içinde (günü belli değil)`}
      >
        <b className="text-sm font-bold uppercase tracking-wide">{AY_KISA[d.getMonth()]}</b>
        <span className="text-2xs font-semibold uppercase tracking-wide mt-0.5 text-muted">ay içi</span>
      </span>
    );
  }
  const e = bitis ? tarihCoz(bitis) : null;
  // Aşama 641: vurgulu kutunun alt yazısı düz text-white (gece açık lacivert dolguda text-white/80 okunmuyordu; index.css 602 koyuya çevirir)
  const gun = e ? Math.round((e.getTime() - d.getTime()) / 864e5) + 1 : 0;
  return (
    <span
      className={cx('w-12 h-12 shrink-0 rounded-xl flex flex-col items-center justify-center leading-none', vurgu ? 'bg-brand text-white' : 'bg-surface-2 text-fg')}
      title={e ? gunAraligiYazi({ tarih, bitis: bitis || '' }) : undefined}
    >
      <b className={cx('font-bold tabular-nums', e ? 'text-sm tracking-tight' : 'text-lg')}>{e ? `${d.getDate()}–${e.getDate()}` : d.getDate()}</b>
      <span className={cx('text-2xs font-semibold uppercase tracking-wide mt-0.5', vurgu ? 'text-white' : 'text-muted')}>
        {e ? (e.getMonth() !== d.getMonth() ? AY_KISA[d.getMonth()] : `${gun} gün`) : GUN_KISA_PAZAR[d.getDay()]}
      </span>
    </span>
  );
};

/** Aşama 327: etkinliğin sürdüğü günler (YYYY-AA-GG) */
export const gunleri = (g: Pick<AktKayit, 'tarih' | 'bitis' | 'ayIcinde'>): string[] => {
  const l: string[] = [];
  if (g.ayIcinde) return l; // günü belli değil: salon çakışması aranmaz
  for (let d = tarihCoz(g.tarih), son = sonGun(g); tarihYaz(d) <= son && l.length < 62; d = gunEkle(d, 1)) l.push(tarihYaz(d));
  return l;
};

/** Aşama 329: seçme kutusu (yarım seçimde çizgi) */
export const SecKutusu: React.FC<{ durum: boolean | 'mixed'; onClick: () => void; etiket: string; id?: string }> = ({ durum, onClick, etiket, id }) => (
  <button data-serbest="seçme kutusu"
    type="button"
    id={id}
    role="checkbox"
    aria-checked={durum}
    aria-label={etiket}
    title={etiket}
    onClick={onClick}
    className="w-9 h-9 -m-2 shrink-0 grid place-items-center rounded-lg cursor-pointer hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 transition-colors"
  >
    <span
      className={cx(
        'w-[18px] h-[18px] rounded-[5px] border grid place-items-center transition-colors',
        durum ? 'bg-brand border-brand text-white' : 'bg-surface border-line-strong'
      )}
    >
      {durum === 'mixed' ? <Minus className="w-3 h-3" strokeWidth={3} /> : durum ? <Check className="w-3 h-3" strokeWidth={3} /> : null}
    </span>
  </button>
);

// Aşama 641: Aşama 330'un dört kutusu (Kademe / Zaman / Çakışmalar / Kontrol) dört sayı kartına indi; kademe süzgeç çubuğunda.
// Kart süzgeçtir; "gun" ve iki ayrı çakışma görünümü yerine tek "cakisma" (okul dışı + salon), kontrol yalnız "kontrol edilmeyen".
export type Odak = '' | 'hafta' | 'ay' | 'cakisma' | 'kontrol' | 'bana';
export const ODAK_ADI: Record<Exclude<Odak, ''>, string> = {
  hafta: 'Bu hafta',
  ay: 'Bu ay',
  cakisma: 'Çakışmalar',
  kontrol: 'Geçmiş · kontrol bekleyen',
  bana: 'Durumunu işaretlemeniz beklenen',
};
