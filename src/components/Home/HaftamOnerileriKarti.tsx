// ============================================================================
// Aşama 432: Rehberlik (ve idare) ana sayfası › ÖĞRETMENLERDEN ETÜT ÖNERİLERİ — Haftam'da konu sonunda önerilen
// öğrenciler (ders + konu + öneren başına bir satır). "Etüt yaz" etüt formunu öğrenciler seçili açar; etüt kaydedilince
// öneri veritabanında kendiliğinden kapanır (sql/432). "Kapat" etüt yazmadan kapatır. Liste büyümez: en çok 4 satır.
// Yalnız Haftam ve Etütler bölümleri açık kurumda; canlı sinyalle yenilenir.
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { dataService } from '../../services/dataService';
import { useTabloSurumu } from '../../lib/tabloSurumu';
import { hataBildir } from '../../lib/bildirim';
import type { setQuickFocus } from '../../lib/quickFocus';
import type { TeacherTabType } from '../../types';
import { haftamOneriKapat, kurumEtutOnerileri, type EtutOnerisi } from '../../services/haftamService';

const TABLOLAR = ['etut_onerisi'] as const;
type Go = (tab: TeacherTabType, focus?: Parameters<typeof setQuickFocus>) => void;

export function HaftamOnerileriKarti({ go }: { go: Go }) {
  const acik = dataService.canUseTab('haftam') && dataService.canUseTab('etuts');
  const surum = useTabloSurumu(TABLOLAR, acik);
  const [liste, setListe] = useState<EtutOnerisi[]>([]);
  const [tum, setTum] = useState(false);
  useEffect(() => {
    if (!acik) return;
    let iptal = false;
    void kurumEtutOnerileri().then((l) => !iptal && setListe(l));
    return () => {
      iptal = true;
    };
  }, [acik, surum]);
  const gruplar = useMemo(() => {
    const ogr = new Map(dataService.getStudents().map((s) => [s.id, s] as const));
    const m = new Map<string, { k: string; ders: string; konu: string; oneren: string; ids: string[]; adlar: string[]; oneriIds: string[]; sinif: Set<string>; t: string }>();
    for (const o of liste) {
      const k = `${o.ders}|${o.konu}|${o.oneren}`;
      const g = m.get(k) || { k, ders: o.ders, konu: o.konu, oneren: o.oneren_ad, ids: [], adlar: [], oneriIds: [], sinif: new Set<string>(), t: o.created_at };
      g.ids.push(o.student_id);
      g.oneriIds.push(o.id);
      const s = ogr.get(o.student_id);
      g.adlar.push(s?.name || 'Öğrenci');
      if (s?.className) g.sinif.add(s.className);
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => (a.t < b.t ? 1 : -1));
  }, [liste]);
  if (!acik || !gruplar.length) return null;
  const gorunen = tum ? gruplar : gruplar.slice(0, 4);
  const kapat = async (ids: string[]) => {
    try {
      await haftamOneriKapat(ids);
      setListe((l) => l.filter((o) => !ids.includes(o.id)));
    } catch (e) {
      hataBildir('Öneri kapatılamadı', e instanceof Error ? e.message : undefined);
    }
  };
  return (
    <section className="od-card" aria-labelledby="rh-h-oneri" id="rh-etut-onerileri">
      <div className="od-card-h">
        <div>
          <h2 id="rh-h-oneri">
            Öğretmenlerden etüt önerileri <span className="tnum">{liste.length}</span>
          </h2>
          <p>Haftam’da konu sonunda önerilen öğrenciler; etüt yazılınca kendiliğinden kapanır</p>
        </div>
      </div>
      <ul className="divide-y divide-line">
        {gorunen.map((g) => (
          <li key={g.k} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
            <span className="min-w-0 flex-1">
              <b className="block text-sm text-fg truncate" title={g.konu}>
                {g.ders} · {g.konu || 'konu'}
              </b>
              <span className="block text-xs text-muted truncate" title={g.adlar.join(', ')}>
                {g.oneren} · {[...g.sinif].join(', ')} · {g.adlar.length} öğrenci: {g.adlar.slice(0, 4).join(', ')}
                {g.adlar.length > 4 ? ` +${g.adlar.length - 4}` : ''}
              </span>
            </span>
            <button type="button" className="od-link" onClick={() => void kapat(g.oneriIds)}>
              Kapat
            </button>
            {dataService.canPlanEtut() && (
              <button type="button" className="ak-btn w-24 primary" onClick={() => go('etuts', ['action', 'etut-create-ogrenci', g.ids.join(',')])}>
                Etüt yaz
              </button>
            )}
          </li>
        ))}
      </ul>
      {gruplar.length > 4 && (
        <button type="button" className="od-link" onClick={() => setTum((x) => !x)}>
          {tum ? 'Daha az göster' : `+${gruplar.length - 4} öneri daha`}
        </button>
      )}
    </section>
  );
}
export default HaftamOnerileriKarti;
