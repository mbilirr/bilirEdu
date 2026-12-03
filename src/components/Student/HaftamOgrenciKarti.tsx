// ============================================================================
// Aşama 484: Öğrenci ana sayfası › "Bu hafta derslerimde". Öğretmenin paylaştığı küçük özet: dersin hedefi, kitap sayfası, hazırlık ve
// (ders işlendiyse) kilit soru. Kendini deneme işareti yalnız bu cihazda tutulur; öğretmene ya da sunucuya gitmez.
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Check, ChevronDown, Target } from 'lucide-react';
import { haftamOgrenciBuHafta, type HaftamOgrenciHafta } from '../../services/haftamService';

const ISARET = 'haftam.ogr.kilit';
const isaretOku = (): string[] => {
  try {
    const x = JSON.parse(localStorage.getItem(ISARET) || '[]');
    return Array.isArray(x) ? x.filter((v) => typeof v === 'string').slice(-200) : [];
  } catch {
    return [];
  }
};

export const HaftamOgrenciKarti: React.FC = () => {
  const [hafta, setHafta] = useState<HaftamOgrenciHafta[] | null>(null);
  const [acik, setAcik] = useState<string>('');
  const [yapildi, setYapildi] = useState<string[]>(isaretOku);
  const yukle = useCallback(() => {
    void haftamOgrenciBuHafta().then(setHafta);
  }, []);
  useEffect(() => {
    yukle();
    const f = () => document.visibilityState === 'visible' && yukle();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [yukle]);
  if (!hafta?.length) return null; // paylaşılan plan yoksa kart hiç çizilmez
  const isaretle = (k: string) =>
    setYapildi((l) => {
      const yeni = l.includes(k) ? l.filter((x) => x !== k) : [...l, k];
      try { localStorage.setItem(ISARET, JSON.stringify(yeni.slice(-200))); } catch { /* özel gezinme: yalnız bu oturumda kalır */ }
      return yeni;
    });
  return (
    <section className="kl-card" aria-label="Bu hafta derslerimde" id="ogr-haftam">
      <div className="kl-card-h">
        <div>
          <h3>Bu Hafta Derslerimde</h3>
          <p>Öğretmenin paylaştığı hedefler</p>
        </div>
      </div>
      <div className="space-y-3">
        {hafta.map((h) => {
          const siradaki = h.dersler.find((d) => !d.isledi) || null;
          return (
            <div key={h.id} className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-muted">{h.ders}{h.tema ? ` · ${h.tema}` : ''}</div>
              <ul className="space-y-1.5">
                {h.dersler.map((d) => {
                  const k = `${h.id}.${d.no}`;
                  const ac = acik === k || (!acik && siradaki?.no === d.no);
                  return (
                    <li key={d.no} className="rounded-xl border border-line bg-surface">
                      <button type="button" className="w-full flex items-center gap-2 px-3 py-2 text-left" aria-expanded={ac} onClick={() => setAcik(ac ? '-' : k)}>
                        <span className="grid place-items-center w-6 h-6 rounded-full bg-surface-2 text-2xs font-semibold tabular-nums text-fg-2 shrink-0">
                          {d.isledi ? <Check className="w-3.5 h-3.5 text-success-fg" aria-label="İşlendi" /> : d.no}
                        </span>
                        <span className="min-w-0 flex-1 text-sm font-medium text-fg truncate" title={d.ad}>{d.ad}</span>
                        {siradaki?.no === d.no && <span className="ui-chip ui-chip-brand">sıradaki</span>}
                        <ChevronDown className={`w-4 h-4 text-muted transition-transform ${ac ? 'rotate-180' : ''}`} />
                      </button>
                      {ac && (
                        <div className="px-3 pb-3 space-y-2 text-sm text-fg-2">
                          {d.hedef && (
                            <p className="flex gap-1.5"><Target className="w-4 h-4 mt-0.5 shrink-0 text-muted" /><span>{d.hedef}</span></p>
                          )}
                          {d.kitap && (
                            <p className="flex gap-1.5"><BookOpen className="w-4 h-4 mt-0.5 shrink-0 text-muted" /><span>Ders kitabı {d.kitap}</span></p>
                          )}
                          {d.hazirlik && !d.isledi && <p className="text-xs"><span className="font-semibold text-fg">Derse hazırlık: </span>{d.hazirlik}</p>}
                          {d.isledi && d.kilit && (
                            <div className="rounded-lg bg-surface-2 px-3 py-2">
                              <div className="text-2xs font-semibold uppercase tracking-wider text-muted">Kendini dene</div>
                              <p className="mt-0.5 text-sm text-fg">{d.kilit}</p>
                              <button type="button" className="ui-link text-xs mt-1" onClick={() => isaretle(k)}>
                                {yapildi.includes(k) ? 'Cevapladım ✓ (geri al)' : 'Kendi kendime cevapladım'}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default HaftamOgrenciKarti;
