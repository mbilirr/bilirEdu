// ============================================================================
// Aşama 414: çoklu seçimli açılır liste (masada "Memnun olduğu" / "Şikâyetçi olduğu"). SubjectMultiSelect ile aynı
// görünüm (32 px kutu, işaretli satırlar); o bileşen derse özel yazılar taşıdığı için genel hâli burada. Esc yalnız
// listeyi kapatır, pencere açık kalır; dışarı tıklayınca kapanır.
// ============================================================================
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from '../../ui/kit';

export const CokluSecim: React.FC<{
  id: string;
  /** başlığın id'si (ekran okuyucu düğmeyi bu adla okur) */
  etiketId?: string;
  secenekler: ReadonlyArray<{ k: string; ad: string }>;
  value: string[];
  onChange: (v: string[]) => void;
  bos?: string;
}> = ({ id, etiketId, secenekler, value, onChange, bos = 'Seçiniz' }) => {
  const [acik, setAcik] = useState(false);
  const kutu = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!acik) return;
    const disari = (e: MouseEvent) => kutu.current && !kutu.current.contains(e.target as Node) && setAcik(false);
    document.addEventListener('mousedown', disari);
    return () => document.removeEventListener('mousedown', disari);
  }, [acik]);
  const sirali = (l: string[]) => secenekler.map((s) => s.k).filter((k) => l.includes(k));
  const degistir = (k: string) => onChange(sirali(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]));
  const etiket = value.length ? secenekler.filter((s) => value.includes(s.k)).map((s) => s.ad).join(', ') : bos;
  return (
    <div className="relative w-full" ref={kutu}>
      <button
        type="button"
        id={id}
        aria-haspopup="listbox"
        aria-expanded={acik}
        aria-labelledby={etiketId ? `${etiketId} ${id}` : undefined}
        onClick={() => setAcik((v) => !v)}
        className={cx(
          'w-full h-8 flex items-center gap-2 px-3 rounded-lg border bg-surface text-left cursor-pointer transition-colors',
          acik ? 'border-brand ring-2 ring-brand/20' : 'border-line-strong hover:border-subtle'
        )}
      >
        <span className={cx('min-w-0 flex-1 text-xs truncate', value.length ? 'font-semibold text-fg' : 'text-subtle')}>{etiket}</span>
        <ChevronDown className={cx('w-3.5 h-3.5 text-muted shrink-0 transition-transform', acik && 'rotate-180')} aria-hidden />
      </button>
      {acik && (
        <div
          className="absolute z-30 mt-1.5 w-full rounded-xl border border-line bg-surface shadow-pop overflow-hidden"
          role="listbox"
          aria-multiselectable="true"
          aria-labelledby={etiketId}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              setAcik(false);
              document.getElementById(id)?.focus();
            }
          }}
        >
          {secenekler.map((s) => {
            const on = value.includes(s.k);
            return (
              <label key={s.k} className={cx('flex items-center gap-2.5 px-3 py-2 cursor-pointer border-b border-line last:border-b-0', on ? 'bg-brand-soft' : 'hover:bg-surface-2')}>
                <input type="checkbox" checked={on} onChange={() => degistir(s.k)} className="w-4 h-4 accent-[var(--color-brand)] cursor-pointer" />
                <span className="text-sm text-fg">{s.ad}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
};
