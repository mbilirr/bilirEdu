// ============================================================================
// Aşama 753: Adaylar / Salonlar sayfasında hangi sınavla çalışıldığı (birden çok kurum sınavı varsa)
// ============================================================================
import React from 'react';
import { SelectBox } from '../FormParts';
import type { BursSinav } from '../../../lib/bursluluk/tipler';

export const SinavSecici: React.FC<{ liste: BursSinav[]; secili: string; onSec: (id: string) => void }> = ({ liste, secili, onSec }) => (
  <div className="w-full sm:w-64">
    <SelectBox aria-label="Sınav" value={secili} onChange={(e) => onSec(e.target.value)}>
      {liste.map((s) => (
        <option key={s.id} value={s.id}>
          {s.ad} · {s.yil}
        </option>
      ))}
    </SelectBox>
  </div>
);
