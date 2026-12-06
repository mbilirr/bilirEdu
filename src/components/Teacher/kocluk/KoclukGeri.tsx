// Aşama 534: koçluk sayfalarında sol üstteki "geri" düğmesi. Soluk yazı bağlantısı yerine indigo, belirgin düğme;
// grup sayfasında ve öğrenci tam sayfasında aynı görünüm.
import React from 'react';
import { ArrowLeft } from 'lucide-react';

export const KoclukGeri: React.FC<{ onClick: () => void; children: React.ReactNode; id?: string }> = ({ onClick, children, id }) => (
  <button type="button" id={id} onClick={onClick} className="ui-btn bg-brand text-white shadow-sm hover:brightness-110 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas max-w-full">
    <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden />
    <span className="truncate">{children}</span>
  </button>
);
export default KoclukGeri;
