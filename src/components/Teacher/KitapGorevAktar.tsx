// Aşama 670: yapılmayan kitap görevlerini gelecek haftaya aktar (Mustafa, 10 Ara).
// Aşama 779 (Mustafa, 18 Ara: "yapılmayanları diğer plana isteğe göre aktarabilsem"): yalnız kitap görevleri değil,
// gönderilmiş ve yapılmamış BÜTÜN görevler; hangilerinin aktarılacağı tek tek işaretlenir, hedef hafta seçilir (gelecek
// 4 hafta). Seç › Aktar ile seçilen görevler de bu pencereyle aktarılır. Sınıf planından gelen görevler (kaynakGorev)
// aktarılmaz. Eski hafta olduğu gibi kalır; hedef haftada aynı görev varsa tekrar eklenmez.
import React, { useMemo, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import type { Student } from '../../types';
import { Modal, cx } from '../ui/kit';
import { addDaysYmd, applyPlan, planDayName, weekRangeLabel, type PlanItem } from '../../services/studyPlanService';
import { transferPlansForStudents } from '../../lib/planToTarget';
import { dataService } from '../../services/dataService';

export { yapilmayanGorevler } from '../../lib/planAktar'; // Aşama 779

const HAFTA_SAYISI = 4;

export const KitapGorevAktar: React.FC<{
  student: Student;
  weekStart: string;
  items: PlanItem[];
  canSubject: (s: string) => boolean;
  senderName: string;
  /** Aşama 779: Seç › Aktar ile açılınca başlık "Seçilen Görevleri Aktar" */
  secimden?: boolean;
  onClose: (sonuc: { hedefHafta: string } | null) => void;
}> = ({ student, weekStart, items, canSubject, senderName, secimden = false, onClose }) => {
  const haftalar = useMemo(() => Array.from({ length: HAFTA_SAYISI }, (_, i) => addDaysYmd(weekStart, 7 * (i + 1))), [weekStart]);
  const [hedef, setHedef] = useState(haftalar[0]);
  const aktarilir = useMemo(() => items.filter((i) => !i.kaynakGorev && canSubject(i.subject)), [items, canSubject]);
  const [secili, setSecili] = useState<Set<string>>(() => new Set(aktarilir.map((i) => i.id)));
  const [send, setSend] = useState(false); // Aşama 639 ile aynı: kopya taslak kalır, göndermek için işaretlenir
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ added: number; skipped: number } | null>(null);
  const liste = aktarilir.filter((i) => secili.has(i.id));

  const run = async () => {
    if (running || !liste.length) return;
    setRunning(true);
    setError(null);
    try {
      const r = await applyPlan({ items: liste, targetStudentIds: [student.id], targetWeek: hedef, send, senderName, canUseSubject: canSubject });
      if (r.koc.length) throw new Error(`Öğrenci koçluk grubunda${r.koc[0].kocAd ? ` (koçu: ${r.koc[0].kocAd})` : ''}; haftalık planını koçu verir.`);
      if (r.failed.length) throw new Error(r.failed[0].message);
      if (send) {
        await transferPlansForStudents([student], hedef, canSubject);
        void dataService.syncPlanWeekStarts();
      }
      setSonuc({ added: r.added, skipped: r.skipped });
    } catch (e: any) {
      setError(e?.message || 'Görevler aktarılamadı.');
    } finally {
      setRunning(false);
    }
  };

  const degistir = (id: string) =>
    setSecili((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Modal size="md"
      open
      onClose={() => onClose(null)}
      id="plan-kitap-aktar"
      icon={CalendarPlus}
      tone="brand"
      title={secimden ? 'Seçilen Görevleri Aktar' : 'Yapılmayan Görevleri Aktar'}
      description={`${student.name} · ${weekRangeLabel(weekStart)} → ${weekRangeLabel(hedef)}`}
      footer={
        sonuc ? (
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => onClose(null)}>
              Kapat
            </button>
            <button type="button" id="plan-kitap-aktar-git" className="ui-btn ui-btn-primary" onClick={() => onClose({ hedefHafta: hedef })}>
              Hedef Haftayı Aç
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => onClose(null)}>
              Vazgeç
            </button>
            <button type="button" id="plan-kitap-aktar-run" className="ui-btn ui-btn-primary" disabled={running || !liste.length} onClick={run}>
              {running ? 'Aktarılıyor…' : `${liste.length} Görevi Aktar`}
            </button>
          </>
        )
      }
    >
      {sonuc ? (
        <div id="plan-kitap-aktar-sonuc" className="rounded-xl bg-success-soft text-success-fg px-4 py-3 text-sm font-semibold">
          {sonuc.added} görev {weekRangeLabel(hedef)} haftasına aktarıldı{sonuc.skipped ? `, ${sonuc.skipped} görev orada zaten vardı` : ''}.
          {send ? ' Öğrenciye ödev olarak gönderildi.' : ' Taslak olarak duruyor.'}
        </div>
      ) : (
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="ui-eyebrow">Hedef Hafta</span>
            <select id="plan-kitap-aktar-hafta" className="ui-field h-8 w-full" value={hedef} onChange={(e) => setHedef(e.target.value)}>
              {haftalar.map((h, i) => (
                <option key={h} value={h}>
                  {weekRangeLabel(h)}
                  {i === 0 ? ' (gelecek hafta)' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1">
            <span className="ui-eyebrow">Aktarılacaklar</span>
            <ul className="space-y-1.5 text-sm max-h-72 overflow-y-auto" id="plan-kitap-aktar-liste">
              {aktarilir.map((i) => {
                const on = secili.has(i.id);
                return (
                  <li key={i.id}>
                    <label className={cx('flex items-start gap-2.5 cursor-pointer rounded-xl border px-3 py-2', on ? 'border-brand' : 'border-line')}>
                      <input type="checkbox" data-aktar-gorev={i.id} checked={on} onChange={() => degistir(i.id)} className="mt-0.5 w-4 h-4 accent-[var(--color-brand)]" />
                      <span className="min-w-0">
                        <span className="font-semibold text-fg">{planDayName(weekStart, i.day).slice(0, 3)} · {i.subject}</span>
                        {i.book && <span className="text-fg-2"> · {i.book}</span>}
                        {i.questionCount > 0 && <span className="text-fg-2 tabular-nums"> · {i.questionCount} soru</span>}
                        {i.note && <span className="block text-xs text-muted break-words">{i.note}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
          <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-line px-3 py-2.5">
            <input type="checkbox" id="plan-kitap-aktar-send" checked={send} onChange={(e) => setSend(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--color-brand)]" />
            <span className="text-sm">
              <span className="font-semibold text-fg">Öğrenciye hemen ödev olarak gönderilsin</span>
              <span className="block text-xs text-muted">İşaretlemezseniz hedef haftada taslak kalır.</span>
            </span>
          </label>
          <p className="text-xs text-muted">Görevler aynı güne eklenir; bu haftadaki görevler olduğu gibi kalır. Hedef haftada aynı görev varsa tekrar eklenmez.</p>
          {error && (
            <div role="alert" className="rounded-xl bg-danger-soft text-danger-fg px-3 py-2 text-xs font-semibold">
              {error}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
