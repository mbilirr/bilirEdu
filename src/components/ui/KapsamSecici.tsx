import React from 'react';
import { duzeyYazi, setTumOkul, type TakipKapsami } from '../../lib/takipKapsami';

// Aşama 459: "5–6. sınıflar | Tüm okul" seçimi (ortak .ui-seg). Kapsamı olmayan kişide hiç çizilmez.
// Seçim bütün sayfalarda tek: burada değişince ana sayfa ve öteki sayfalar aynı anda güncellenir.
export const KapsamSecici: React.FC<{ kapsam: TakipKapsami; className?: string }> = ({ kapsam, className }) => {
  if (!kapsam.duzeyler.length) return null;
  const btn = 'ui-seg-btn w-32';
  return (
    <div className={`ui-seg${className ? ` ${className}` : ''}`} role="group" aria-label="Gösterilen sınıflar" data-kapsam={kapsam.tumOkul ? 'tum' : 'benim'}>
      <button type="button" className={btn} aria-pressed={!kapsam.tumOkul} onClick={() => setTumOkul(false)} title="Takip ettiğiniz sınıf düzeyleri">
        {duzeyYazi(kapsam.duzeyler)}
      </button>
      <button type="button" className={btn} aria-pressed={kapsam.tumOkul} onClick={() => setTumOkul(true)}>
        Tüm okul
      </button>
    </div>
  );
};
