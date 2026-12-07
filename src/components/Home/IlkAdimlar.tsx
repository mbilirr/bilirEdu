// ============================================================================
// Aşama 616: İLK ADIMLAR (Tasarım raporu B2 öneri 9). Yeni öğretmen / öğrenci için ana sayfada üç adımlık şerit.
// Adımlar veriden kendiliğinden işaretlenir (ödev verildi, bölüm açıldı…); hepsi bitince ya da "Kapat" denince
// bir daha görünmez (bu cihazda, kişiye bağlı). Kurum yöneticisinin "%43 kurum hazır" kartının kişisel karşılığı.
// ============================================================================
import React, { useState } from 'react';
import { Check, X } from 'lucide-react';

export interface IlkAdim {
  id: string;
  ad: string;
  alt: string;
  bitti: boolean;
  on: () => void;
}

const kapaliMi = (anahtar: string) => {
  try {
    return localStorage.getItem(anahtar) === '1';
  } catch {
    return false;
  }
};

export const IlkAdimlar: React.FC<{ kisi: string | undefined | null; adimlar: IlkAdim[]; baslik?: string }> = ({ kisi, adimlar, baslik = 'İlk adımlar' }) => {
  const anahtar = `bilir_ilk_adim_kapali_v1|${kisi || ''}`;
  const [kapali, setKapali] = useState(() => !kisi || kapaliMi(anahtar));
  const biten = adimlar.filter((a) => a.bitti).length;
  if (kapali || adimlar.length < 2 || biten === adimlar.length) return null;
  const kapat = () => {
    try {
      localStorage.setItem(anahtar, '1');
    } catch {
      /* yalnız bu açılışta kapanır */
    }
    setKapali(true);
  };
  return (
    <section className="ilk-adim rounded-2xl border border-line bg-surface p-4 shadow-sm" aria-label={baslik}>
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-fg">{baslik}</h2>
          <p className="text-xs text-muted">
            {biten} / {adimlar.length} tamam · bitince bu şerit kendiliğinden kalkar
          </p>
        </div>
        <button type="button" className="ui-btn-mini" onClick={kapat} aria-label="İlk adımları kapat" title="Kapat">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="h-1 rounded-full bg-surface-2 overflow-hidden mb-3" aria-hidden="true">
        <i className="ilk-adim-cubuk block h-full w-full bg-success origin-left transition-transform duration-500 motion-reduce:transition-none" style={{ transform: `scaleX(${biten / adimlar.length})` }} />
      </div>
      <ol className="grid gap-2 sm:grid-cols-3">
        {adimlar.map((a, i) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={a.on}
              className={`w-full h-full text-left rounded-xl border px-3 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${a.bitti ? 'border-line bg-surface-2/60' : 'border-line-strong bg-surface hover:bg-surface-2'}`}
            >
              <span className={`mt-0.5 w-5 h-5 shrink-0 rounded-full grid place-items-center text-2xs font-bold ${a.bitti ? 'bg-success text-white' : 'bg-surface-2 text-fg-2 border border-line-strong'}`} aria-hidden="true">
                {a.bitti ? <Check className="w-3 h-3" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className={`block text-xs font-semibold ${a.bitti ? 'text-muted line-through' : 'text-fg'}`}>{a.ad}</span>
                <span className="block text-xs text-muted mt-0.5">{a.alt}</span>
                <span className="sr-only">{a.bitti ? ' (tamamlandı)' : ''}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
};
