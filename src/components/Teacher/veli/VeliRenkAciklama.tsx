// Aşama 414: satır renklerinin kısa açıklaması (listelerin üstünde, tek satır) · Aşama 621: kız turuncu, erkek lacivert
import React from 'react';

export const VeliRenkAciklama: React.FC<{ tamam: string }> = ({ tamam }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-muted" aria-label="Satır renkleri">
    <span className="inline-flex items-center gap-1.5">
      <span className="veli-kiz veli-renk-nokta" aria-hidden />
      Kız öğrenci velisi
    </span>
    <span className="inline-flex items-center gap-1.5">
      <span className="veli-erkek veli-renk-nokta" aria-hidden />
      Erkek öğrenci velisi
    </span>
    <span className="inline-flex items-center gap-1.5">
      <span className="veli-tamam veli-renk-nokta" aria-hidden />
      {tamam}
    </span>
  </div>
);
