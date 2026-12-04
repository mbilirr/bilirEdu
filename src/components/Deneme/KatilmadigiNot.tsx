import React from 'react';
import { CalendarX2 } from 'lucide-react';

/**
 * Aşama 502b: karnenin sonundaki "katılmadığı denemeler" notu (ekran). PDF'teki notla aynı metin
 * (lib/deneme/karneBuilder.ts katilmadigiNotu); not yoksa hiçbir şey çizmez.
 */
export const KatilmadigiNot: React.FC<{ not: string }> = ({ not }) =>
  not ? (
    <p role="note" id="karne-katilmadigi" className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning-fg">
      <CalendarX2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        <span className="font-semibold">Katılmadığı denemeler: </span>
        {not}
      </span>
    </p>
  ) : null;
