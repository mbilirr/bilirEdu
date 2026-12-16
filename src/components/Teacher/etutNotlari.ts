import { useMemo } from 'react';
import type { Etut, EtutStudentAttendance } from '../../types';
import { dataService } from '../../services/dataService';
import { useDataVersion, useVeriSecici } from '../../lib/useDataVersion';
import { gorulenleriOku, useSeenIds } from '../../lib/useSeenIds';

// ============================================================================
// Aşama 597 (hız raporu H8): etüt notlarının veri ve sayaç kısmı. Ana kabuk (App) yalnız Mesajlar sayacı için
// useGorulmemisEtutNotu'yu kullanır; eskiden bunun için bütün EtutNotesInbox ekranı ana dosyaya giriyordu.
// Ekran (EtutNotesInbox.tsx) Mesajlar açılınca tembel iner. Davranış aynı (Aşama 32 / 113 / 349b / 578).
// ============================================================================

/** Kaç gün öncesine kadarki notlar listelensin */
export const ETUT_NOTE_DAYS = 30;

export interface EtutNoteItem {
  id: string;
  etut: Etut;
  studentId: string;
  studentName: string;
  className: string;
  status: EtutStudentAttendance['status'];
  topic: string; // etüt konusundan farklı anlatılan konu ('' = yok)
  note: string; // öğrenci hakkında not ('' = yok)
  at: string; // ISO ya da YYYY-MM-DD
}

const clean = (s?: string) => (s || '').replace(/\s+/g, ' ').trim();

/** Etütlerin yoklama kayıtlarından not / farklı konu içeren satırları çıkarır (en yeni üstte) */
export function collectEtutNotes(etuts: Etut[], studentInfo: Map<string, { name: string; className: string }>): EtutNoteItem[] {
  const cutoff = new Date(Date.now() - ETUT_NOTE_DAYS * 86400000);
  const cutoffYmd = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
  const out: EtutNoteItem[] = [];
  for (const e of etuts) {
    if ((e.date || '').slice(0, 10) < cutoffYmd) continue;
    const att = e.studentAttendance || {};
    for (const [sid, rec] of Object.entries(att)) {
      if (!rec) continue;
      const note = clean(rec.note);
      const rawTopic = clean(rec.topic);
      // Etüdün kendi konusuyla aynıysa "farklı konu" sayılmaz
      const topic = rawTopic && rawTopic.toLocaleLowerCase('tr-TR') !== clean(e.topic).toLocaleLowerCase('tr-TR') ? rawTopic : '';
      if (!note && !topic) continue;
      const info = studentInfo.get(sid);
      if (!info) continue; // öğretmenin göremediği öğrenci
      const at = rec.updatedAt || rec.markedAt || e.date || '';
      out.push({
        // Not / konu değişirse yeni bilgi sayılır (yeniden "yeni" görünür)
        id: `${e.id}:${sid}:${note}|${topic}`,
        etut: e,
        studentId: sid,
        studentName: info.name || rec.studentName || 'Öğrenci',
        className: info.className,
        status: rec.status,
        topic,
        note,
        at,
      });
    }
  }
  return out.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
}

/** Bu haftanın pazartesisi (YYYY-MM-DD) */
export const weekStartStr = () => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const etutNotlariniTopla = (): EtutNoteItem[] => {
  const info = new Map(dataService.getStudents().map((s) => [s.id, { name: s.name, className: s.className || '' }] as const));
  return collectEtutNotes(dataService.getVisibleEtuts(), info);
};
// Aşama 113: sayaç, listenin açılıştaki dönemiyle aynı aralığı sayar (tüm kurumu gören: bu hafta, diğerleri: son 30 gün)
const gorulmemisSay = (items: EtutNoteItem[], seen: Set<string>): number => {
  const since = dataService.seesAllEtuts() ? weekStartStr() : '';
  return items.filter((x) => !seen.has(x.id) && (!since || (x.etut.date || '').slice(0, 10) >= since)).length;
};
// Aşama 597 (hız raporu H6): öğretmen yoksa (öğrenci oturumu) anahtar boş; sunucuya boşuna istek gitmez
const gorulduAnahtari = () => {
  const id = dataService.getAuthSession()?.role === 'teacher' ? dataService.getCurrentTeacher()?.id : '';
  return id ? `tchr_etutnote_seen_${id}` : '';
};

/** Mesajlar sekmesi: etüt notları listesi ve görülmemiş sayısı */
export function useEtutNotes() {
  const version = useDataVersion(['etut']);
  const [seen, markSeen] = useSeenIds(gorulduAnahtari());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(etutNotlariniTopla, [version]);
  const unseen = gorulmemisSay(items, seen);
  return { items, seen, markSeen, unseen };
}

/**
 * Aşama 349b: üst menüdeki Mesajlar sayacı için yalnız sayı. Ana kabuk (App) bunu kullanır: etüt değiştiğinde
 * sayı aynı kaldıkça bütün ekran yeniden çizilmez.
 */
export function useGorulmemisEtutNotu(): number {
  const [seen] = useSeenIds(gorulduAnahtari());
  return useVeriSecici(['etut'], () => gorulmemisEtutNotuSayisi(seen));
}

// Aşama 732: liste veri sürümü değişene kadar bir kez toplanır; menü rozeti ve menüdeki "Etüt Notları (N)" aynı listeyi sayar
let onbellek: { v: number; items: EtutNoteItem[] } | null = null;
/** Görülmemiş etüt notu sayısı (sekmeyi göremeyene 0). seen verilmezse kayıttan okunur (menü alt sayfa sayısı) */
export function gorulmemisEtutNotuSayisi(seen: Set<string> = gorulenleriOku(gorulduAnahtari())): number {
  if (!dataService.canSeeEtutNotesTab()) return 0; // Aşama 578: sekmeyi göremeyene sayılmaz (menü sayacı sayfayla aynı)
  const v = dataService.veriSurumu;
  if (!onbellek || onbellek.v !== v) onbellek = { v, items: etutNotlariniTopla() };
  return gorulmemisSay(onbellek.items, seen);
}
