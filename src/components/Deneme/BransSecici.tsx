import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { cx } from '../ui/kit';

// ============================================================================
// Aşama 733: çok seçimli branş seçici. Hiç branş seçilmezse karne bütün branşları kapsar;
// bir ya da birkaç branş seçilirse yalnız o branşlar. Liste düğmenin altında açılır, her branşın yanında tik.
// ============================================================================

export interface BransSecenek {
  key: string;
  name: string;
}

/** Düğme yazısı: seçim yoksa "Branş seçiniz", 1-2 seçimde adlar, daha fazlasında "N branş" */
export function bransDugmeYazisi(secenekler: BransSecenek[], secili: string[]): string {
  const adlar = secenekler.filter((s) => secili.includes(s.key)).map((s) => s.name);
  if (!adlar.length) return 'Branş seçiniz';
  if (adlar.length <= 2) return adlar.join(', ');
  return `${adlar.length} branş`;
}

export const BransSecici: React.FC<{
  id?: string;
  secenekler: BransSecenek[];
  value: string[];
  onChange: (keys: string[]) => void;
  className?: string;
  disabled?: boolean;
}> = ({ id, secenekler, value, onChange, className, disabled }) => {
  const [open, setOpen] = useState(false);
  const kutuRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const secili = value.filter((k) => secenekler.some((s) => s.key === k));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (kutuRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const degistir = (key: string) => {
    const yeni = secili.includes(key) ? secili.filter((k) => k !== key) : [...secili, key];
    // seçenek sırasını koru
    onChange(secenekler.map((s) => s.key).filter((k) => yeni.includes(k)));
  };

  const yazi = bransDugmeYazisi(secenekler, secili);

  return (
    <div ref={kutuRef} className="relative">
      <button
        ref={btnRef}
        id={id}
        type="button"
        disabled={disabled || !secenekler.length}
        onClick={() => setOpen((v) => !v)}
        className={cx('ui-input flex items-center gap-2 text-left w-full min-h-11 sm:min-h-0', !secili.length && 'text-muted', className)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={secili.length ? secenekler.filter((s) => secili.includes(s.key)).map((s) => s.name).join(', ') : 'Branş seçilmezse karne bütün branşları kapsar'}
      >
        <span className="truncate flex-1">{yazi}</span>
        <ChevronDown className="w-4 h-4 shrink-0 text-subtle" aria-hidden />
      </button>
      {open && (
        <div data-acilir="" className="absolute left-0 right-0 sm:right-auto sm:min-w-full mt-1 z-(--z-acilir) bg-surface border border-line rounded-xl shadow-pop overflow-hidden">
          <div role="listbox" aria-multiselectable="true" aria-label="Branşlar" className="max-h-72 overflow-y-auto py-1">
            {secenekler.map((s) => {
              const on = secili.includes(s.key);
              return (
                <button
                  key={s.key}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => degistir(s.key)}
                  className={cx('w-full text-left px-3 min-h-11 sm:min-h-9 text-sm flex items-center gap-2 transition-colors hover:bg-surface-2', on ? 'text-fg font-semibold' : 'text-fg-2')}
                >
                  <span className={cx('w-4 h-4 shrink-0 rounded border flex items-center justify-center', on ? 'bg-brand border-brand text-canvas' : 'border-line')} aria-hidden>
                    {on && <Check className="w-3 h-3" />}
                  </span>
                  <span className="truncate flex-1">{s.name}</span>
                </button>
              );
            })}
          </div>
          <div className="border-t border-line p-1.5 flex items-center justify-between gap-2">
            <span className="text-xs text-muted px-1.5">{secili.length ? `${secili.length} branş seçili` : 'Seçim yok: bütün branşlar'}</span>
            {secili.length > 0 && (
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => onChange([])}>
                <X /> Temizle
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
