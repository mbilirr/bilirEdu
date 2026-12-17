// ============================================================================
// Aşama 739 (B18-02, WCAG 2.2.1 Zaman ayarlanabilir): öğrenciye özel ek süre seçicisi — Soru yarışı ve Savunma.
// Yeni oyun hazırlarken (OyunHazirla) ve oyun ayrıntısında (OyunDetay › Öğrenciler) aynı liste kullanılır.
// Disleksi, dikkat eksikliği ya da görme güçlüğü olan öğrenciye ×1,5 / ×2 süre; süre sunucuda hesaplanır.
// ============================================================================
import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Segmented } from '../../ui/kit';
import { EK_SURE_SECENEKLERI, type EkSureListesi } from '../../../services/oyunOturumService';

export const ekSureOzeti = (liste: EkSureListesi, ogrenciler: Array<{ id: string; ad: string }>): string => {
  const ad = new Map(ogrenciler.map((o) => [o.id, o.ad]));
  const l = Object.entries(liste).filter(([id]) => ad.has(id));
  if (!l.length) return 'Ek süre verilen öğrenci yok';
  return l
    .map(([id, c]) => `${ad.get(id)} ×${String(c).replace('.', ',')}`)
    .sort((a, b) => a.localeCompare(b, 'tr'))
    .join(', ');
};

export const EkSureSecici: React.FC<{
  ogrenciler: Array<{ id: string; ad: string }>;
  deger: EkSureListesi;
  onChange: (v: EkSureListesi) => void;
  sureSn?: number;
}> = ({ ogrenciler, deger, onChange, sureSn }) => {
  const [ara, setAra] = useState('');
  const gorunen = useMemo(() => {
    const q = ara.trim().toLocaleLowerCase('tr-TR');
    return [...ogrenciler].sort((a, b) => a.ad.localeCompare(b.ad, 'tr')).filter((o) => !q || o.ad.toLocaleLowerCase('tr-TR').includes(q));
  }, [ogrenciler, ara]);
  const degistir = (id: string, v: string) => {
    const yeni = { ...deger };
    if (v === '1.5' || v === '2') yeni[id] = Number(v) as 1.5 | 2;
    else delete yeni[id];
    onChange(yeni);
  };
  if (!ogrenciler.length) return <p className="py-3 text-center text-xs text-muted">Bu sınıfta etkin öğrenci yok.</p>;
  return (
    <div className="space-y-2" id="ek-sure-secici">
      {ogrenciler.length > 8 && (
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 w-3.5 h-3.5 -translate-y-1/2 text-subtle" aria-hidden />
          <input value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Öğrenci ara" aria-label="Öğrenci ara" className="ui-field w-full pl-8" />
        </label>
      )}
      <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-xl border border-line">
        {gorunen.map((o) => {
          const c = deger[o.id];
          return (
            <li key={o.id} className="flex items-center gap-3 px-3 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-fg">{o.ad}</span>
                {c && sureSn ? <span className="block text-2xs text-muted">soru başı {Math.round(sureSn * c)} sn</span> : null}
              </span>
              <div role="group" aria-label={`${o.ad} ek süre`} className="shrink-0">
                <Segmented<'1' | '1.5' | '2'> size="sm" items={EK_SURE_SECENEKLERI} value={c ? (String(c) as '1.5' | '2') : '1'} onChange={(v) => degistir(o.id, v)} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
