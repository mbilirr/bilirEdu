// ============================================================================
// Aşama 452: Yönetim › Kurumlar › izin verdiğiniz sınıflar altında "Veli iletişimi izni" (yalnız sistem sahibi).
//  Sınıf × kurum: işaretli paylaşılan sınıfta kurum aylık veli araması, veli toplantısı ve öğretmen masası kullanır.
//  Altında yalnız SAYILAR (bu ay görüşülen, son toplantıda randevu / gelen); not, veli adı, telefon yok (veli_paylasim_ozet).
//  İzin kapanınca kurumdaki eski kayıtlar okunur kalır, yeni iş yapılmaz.
// ============================================================================
import React from 'react';
import { PhoneCall } from 'lucide-react';
import { InfoTip } from '../ui/Compact';
import { cx } from '../ui/kit';
import type { VeliPaylasimSatiri } from '../../services/veliIletisimService';

const kisaGun = (ymd: string) => {
  const [, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return `${d} ${['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'][m - 1]}`;
};

export const VeliPaylasimIzni: React.FC<{
  kurumId: string;
  siniflar: Array<{ id: string; ad: string }>;
  secili: string[];
  onChange: (v: string[]) => void;
  bolumAcik: boolean;
  sqlYok: boolean;
  ozet: VeliPaylasimSatiri[];
}> = ({ kurumId, siniflar, secili, onChange, bolumAcik, sqlYok, ozet }) => {
  if (!siniflar.length) return null;
  const kapali = sqlYok || !bolumAcik;
  const satir = new Map(ozet.filter((o) => o.kurum_id === kurumId).map((o) => [o.class_id, o]));
  return (
    <div className="mt-3 rounded-xl border border-line px-3 py-2.5" id={`kurum-veli-izin-${kurumId}`}>
      <p className="text-xs font-bold text-fg flex items-center gap-1.5">
        <PhoneCall className="w-3.5 h-3.5 text-muted" aria-hidden />
        Veli iletişimi izni ({secili.length})
        <InfoTip
          className="align-middle"
          text="İşaretlediğiniz paylaşılan sınıfta bu kurum aylık veli araması, veli toplantısı randevusu ve öğretmen masası kullanır; veli telefonunu yalnız o sınıfın sınıf öğretmeni ve kurum idaresi görür. Notlar kurumundur, siz yalnız sayıları görürsünüz. İzni kaldırınca eski kayıtlar kurumda okunur kalır, yeni arama ve davet yapılmaz."
        />
      </p>
      <p className="text-2xs text-muted mt-0.5 mb-2">
        {sqlYok ? '452 numaralı SQL çalıştırılınca açılır.' : !bolumAcik ? 'Önce yukarıdaki bölümlerden "Veli iletişimi"ni açın.' : 'Aynı sınıfı birden çok kuruma verebilirsiniz; her kurum kendi velilerine ulaşır.'}
      </p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {siniflar.map((c) => {
          const on = secili.includes(c.id);
          const o = satir.get(c.id);
          return (
            <li key={c.id}>
              <label
                className={cx(
                  'flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs',
                  kapali ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                  on ? 'border-brand bg-brand-soft text-fg' : 'border-line text-fg-2'
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 accent-brand"
                  data-testid="kurum-veli-izin"
                  disabled={kapali}
                  checked={on}
                  onChange={(e) => onChange(e.target.checked ? [...secili, c.id] : secili.filter((x) => x !== c.id))}
                />
                <span className="min-w-0">
                  <span className="block font-semibold truncate">{c.ad}</span>
                  {o && (o.izin || o.gorusulen > 0 || o.toplanti) ? (
                    <span className="block text-2xs text-muted tabular-nums">
                      Bu ay görüşülen {o.gorusulen}/{o.ogrenci}
                      {o.toplanti ? ` · ${kisaGun(o.toplanti.tarih)} toplantısı: ${o.toplanti.randevu} randevu, ${o.toplanti.gelen} geldi` : ''}
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default VeliPaylasimIzni;
