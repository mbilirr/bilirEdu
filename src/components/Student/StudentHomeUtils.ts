import type { ClassGroup, Etut, Homework, HomeworkSubmission, Student } from '../../types';
import { kontroldenSonraTeslim, ogrenciTeslimEtti } from '../../lib/odevTeslimZamani'; // Aşama 709

// ============================================================================
// Öğrenci ana sayfası yardımcıları
// Tarihler her zaman YEREL saatle (Türkiye) hesaplanır; toISOString() kullanılmaz.
// ============================================================================

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * "YYYY-MM-DD", "YYYY-MM-DDTHH:mm(:ss)" (yerel) veya tam ISO ("...Z" / "+03:00") metni Date'e çevirir.
 * Yalnızca gün verilmişse o günün sonu (23:59:59) kabul edilir. Geçersizse null.
 */
export function parseLocalDateTime(value?: string | null): Date | null {
  if (!value) return null;
  const s = value.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59, 999);
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t);
}

/** Yerel tarih → YYYY-MM-DD */
export const localYmd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** Etüdün başlangıç zamanı (yerel). */
export function etutStart(e: Etut): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.date || '');
  if (!m) return null;
  const t = /^(\d{1,2}):(\d{2})/.exec(e.time || '');
  return new Date(+m[1], +m[2] - 1, +m[3], t ? +t[1] : 0, t ? +t[2] : 0);
}

export function etutEnd(e: Etut): Date | null {
  const start = etutStart(e);
  if (!start) return null;
  // Saat girilmemiş etüt gün boyunca "bugünün etüdü" sayılır
  if (!/^\d{1,2}:\d{2}/.test(e.time || '')) return new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59);
  return new Date(start.getTime() + (Number(e.duration) || 45) * 60000);
}

// ---------------------------------------------------------------------------
// Ödev durumu
// ---------------------------------------------------------------------------
export type StudentHomeworkState = 'done' | 'excused' | 'overdue' | 'open';

/**
 * Öğretmen "yapmadı / eksik / gelmedi" işaretlediğinde de teslim satırı oluşur (status: 'not_submitted'),
 * bu yüzden satırın varlığı "yapıldı" demek değildir.
 * - izinli → sayılmaz (excused)
 * - yaptı veya gerçek teslim (on_time / late) → yapıldı (öğretmen olumsuz işaretlemediyse)
 * - aksi hâlde teslim tarihi geçtiyse → gecikmiş, geçmediyse → bekliyor
 */
/** Aşama 581: Ödevlerim rozeti ana sayfayla aynı kuraldan (homeworkStateFor) üretilir: öğretmenin kontrol işareti
 *  (izinli / yapmadı / eksik / gelmedi) ve yerel son gün (gün sonu 23:59) dahil. Eski ayrı hesap UTC gece yarısını alıyordu. */
export function odevRozeti(hw: Homework, sub: HomeworkSubmission | undefined, nowMs: number): { label: string; emoji: string; badgeClass: string } {
  const iyi = 'bg-success-soft text-success-fg border-success/30';
  const uyari = 'bg-warning-soft text-warning-fg border-warning/30';
  const kotu = 'bg-danger-soft text-danger-fg border-danger/30';
  const notr = 'bg-surface-2 text-fg-2 border-line-strong';
  const st = homeworkStateFor(hw, sub, nowMs);
  const cs = sub?.checkStatus;
  if (st === 'excused') return { label: 'İzinli', emoji: '\u{1F4CB}', badgeClass: notr };
  // Aşama 709: öğretmenin olumsuz işaretinden SONRA teslim etti: öğretmen yeniden bakacak
  if (kontroldenSonraTeslim(sub) && cs !== 'yapti' && cs !== 'izinli')
    return { label: 'Teslim Edildi · Kontrol Bekliyor', emoji: '\u{1F4E8}', badgeClass: uyari };
  if (st === 'done') {
    if (sub?.status === 'late' && ogrenciTeslimEtti(sub)) return { label: 'Gecikmeli Teslim', emoji: '\u26A0\uFE0F', badgeClass: uyari };
    return { label: sub?.status === 'on_time' ? 'Zamanında Teslim Edildi' : 'Tamamlandı', emoji: '\u{1F31F}', badgeClass: iyi };
  }
  // Aşama 709 (tek durum sözlüğü): Gelmedi nötr (Ödev kontrolü ve veli sayfasıyla aynı renk)
  if (cs === 'gelmedi') return { label: 'Gelmedi', emoji: '\u{1F4CB}', badgeClass: notr };
  if (cs === 'yapmadi' || cs === 'eksik' || cs === 'getirmedi') // Aşama 624: getirmedi
    return { label: cs === 'yapmadi' ? 'Yapılmadı' : cs === 'eksik' ? 'Eksik' : 'Getirilmedi', emoji: '\u{1F6A8}', badgeClass: kotu };
  if (st === 'overdue') return { label: 'Teslim Edilmedi (Gecikti)', emoji: '\u{1F6A8}', badgeClass: kotu };
  const due = parseLocalDateTime(hw.dueDate);
  if (due && due.getTime() - nowMs <= 48 * 3600000) return { label: 'Yaklaşıyor (Son 48s)', emoji: '\u23F3', badgeClass: uyari };
  return { label: 'Bekliyor', emoji: '\u{1F4DD}', badgeClass: notr };
}

export function homeworkStateFor(hw: Homework, sub: HomeworkSubmission | undefined, nowMs: number): StudentHomeworkState {
  const cs = sub?.checkStatus;
  if (cs === 'izinli') return 'excused';
  const negative = cs === 'yapmadi' || cs === 'eksik' || cs === 'gelmedi' || cs === 'getirmedi'; // Aşama 624
  // Aşama 709: "teslim" yalnız öğrencinin gerçek teslimi (öğretmenin açıp işaretini değiştirdiği satır değil)
  if (sub && !negative && (cs === 'yapti' || ogrenciTeslimEtti(sub))) return 'done';
  const due = parseLocalDateTime(hw.dueDate);
  if (due && due.getTime() < nowMs) return 'overdue';
  return 'open';
}

// ---------------------------------------------------------------------------
// Etüt bu öğrenciye mi?
// ---------------------------------------------------------------------------
const norm = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

const gradeNum = (s?: string | null): number | null => {
  const m = /^\s*(\d{1,2})(?!\d)/.exec(s || '');
  return m ? +m[1] : null;
};

/**
 * Etüt bu öğrenciye ait mi?
 * - Öğrenci etüde tek tek eklenmişse veya yoklama listesinde varsa: evet.
 * - Öğrenci listesi "herkes" / boş olan (eski) etütler yalnızca etüdün sınıf/kademe bilgisi
 *   öğrencininkiyle eşleşirse gösterilir; hiçbir bilgi yoksa gösterilmez.
 */
export function isEtutForStudent(
  e: Etut,
  student: Pick<Student, 'id' | 'className' | 'gradeLevel' | 'schoolLevel' | 'classId'>,
  studentClass?: Pick<ClassGroup, 'name' | 'gradeLevel' | 'schoolLevel'> | null
): boolean {
  const assigned = e.assignedStudentIds;
  if (Array.isArray(assigned) && assigned.includes(student.id)) return true;
  if (e.studentAttendance && e.studentAttendance[student.id]) return true;

  const isOpen = assigned === 'all' || !assigned || (Array.isArray(assigned) && assigned.length === 0);
  if (!isOpen) return false;

  const myNames = [student.className, studentClass?.name].filter((x): x is string => !!x).map(norm);
  const myGrade =
    gradeNum(student.gradeLevel) ?? gradeNum(studentClass?.gradeLevel) ?? gradeNum(student.className) ?? gradeNum(studentClass?.name);
  const myLevel = student.schoolLevel || studentClass?.schoolLevel || (myGrade ? (myGrade <= 8 ? 'Ortaokul' : 'Lise') : undefined);

  const labels = (e.gradeLevel || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

  if (labels.length > 0) {
    return labels.some((label) => {
      const n = norm(label);
      if (myNames.includes(n)) return true; // ör. "8. Sınıf - A"
      if (myLevel && n === norm(myLevel)) return true; // ör. "Lise"
      const g = gradeNum(label);
      if (g === null || myGrade === null || g !== myGrade) return false;
      // Şubesiz, tüm sınıf seviyesi etiketi: "8", "8.", "8. Sınıf", "8. sınıflar"
      const rest = n
        .replace(/^\d{1,2}/, '')
        .replace(/sınıf(lar)?/g, '')
        .replace(/[.\-]/g, ' ')
        .trim();
      return rest === '';
    });
  }

  if (e.schoolLevel && myLevel) return e.schoolLevel === myLevel;
  return false;
}
