// Aşama 670: yapılmayan kitap görevlerini gelecek haftaya aktar (Mustafa, 10 Ara).
// Yalnız: öğrenciye gönderilmiş, yapılmamış, kitabı öğrencinin kayıtlı kitap listesinde olan, benim branşımdaki
// öğrenci planı görevleri. Sınıf planından gelen görevler (kaynakGorev) aktarılmaz. Eski hafta olduğu gibi kalır.
import React, { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import type { Student } from '../../types';
import { Modal } from '../ui/kit';
import { addDaysYmd, applyPlan, weekRangeLabel, type PlanItem, type StudentBook } from '../../services/studyPlanService';
import { transferPlansForStudents } from '../../lib/planToTarget';
import { dataService } from '../../services/dataService';

const kitapAnahtar = (s: string) => s.trim().toLocaleLowerCase('tr-TR');

/** Aktarılacak görevler: gönderilmiş, yapılmamış, kayıtlı kitaptan */
export const yapilmayanKitapGorevleri = (items: PlanItem[], books: StudentBook[], canSubject: (s: string) => boolean): PlanItem[] => {
  const kayitli = new Set(books.map((b) => kitapAnahtar(b.title)));
  return items.filter((i) => !i.doneAt && !!i.sentAt && !i.kaynakGorev && !!i.book && kayitli.has(kitapAnahtar(i.book)) && canSubject(i.subject));
};

export const KitapGorevAktar: React.FC<{
  student: Student;
  weekStart: string;
  items: PlanItem[];
  canSubject: (s: string) => boolean;
  senderName: string;
  onClose: (sonuc: { hedefHafta: string } | null) => void;
}> = ({ student, weekStart, items, canSubject, senderName, onClose }) => {
  const hedef = addDaysYmd(weekStart, 7);
  const [send, setSend] = useState(false); // Aşama 639 ile aynı: kopya taslak kalır, göndermek için işaretlenir
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ added: number; skipped: number } | null>(null);

  const run = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const r = await applyPlan({ items, targetStudentIds: [student.id], targetWeek: hedef, send, senderName, canUseSubject: canSubject });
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

  return (
    <Modal size="md"
      open
      onClose={() => onClose(null)}
      id="plan-kitap-aktar"
      icon={CalendarPlus}
      tone="brand"
      title="Yapılmayan Kitap Görevlerini Aktar"
      description={`${student.name} · ${weekRangeLabel(weekStart)} → ${weekRangeLabel(hedef)}`}
      footer={
        sonuc ? (
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => onClose(null)}>
              Kapat
            </button>
            <button type="button" id="plan-kitap-aktar-git" className="ui-btn ui-btn-primary" onClick={() => onClose({ hedefHafta: hedef })}>
              Gelecek Haftayı Aç
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => onClose(null)}>
              Vazgeç
            </button>
            <button type="button" id="plan-kitap-aktar-run" className="ui-btn ui-btn-primary" disabled={running || !items.length} onClick={run}>
              {running ? 'Aktarılıyor…' : `${items.length} Görevi Aktar`}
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
          <ul className="space-y-1.5 text-sm" id="plan-kitap-aktar-liste">
            {items.map((i) => (
              <li key={i.id} className="rounded-xl border border-line px-3 py-2">
                <span className="font-semibold text-fg">{i.subject}</span>
                <span className="text-fg-2"> · {i.book}</span>
                {i.note && <span className="block text-xs text-muted">{i.note}</span>}
              </li>
            ))}
          </ul>
          <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-line px-3 py-2.5">
            <input type="checkbox" id="plan-kitap-aktar-send" checked={send} onChange={(e) => setSend(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--color-brand)]" />
            <span className="text-sm">
              <span className="font-semibold text-fg">Öğrenciye hemen ödev olarak gönderilsin</span>
              <span className="block text-xs text-muted">İşaretlemezseniz gelecek haftada taslak kalır.</span>
            </span>
          </label>
          <p className="text-xs text-muted">Görevler aynı güne eklenir; bu haftadaki görevler olduğu gibi kalır. Gelecek haftada aynı görev varsa tekrar eklenmez.</p>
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
