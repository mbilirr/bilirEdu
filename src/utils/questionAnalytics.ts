import type { jsPDF } from 'jspdf';
import type { UserOptions } from 'jspdf-autotable';
import { StudentQuestionLog, Student, ClassGroup, WeeklyQuestionTarget } from '../types';
// HIZ (Aşama 15): PDF kütüphaneleri ve gömülü yazı tipi (yaklaşık 450 KB) yalnız rapor indirilirken yüklenir
let pdfLibs: {
  JsPDF: typeof import('jspdf').jsPDF;
  autoTable: typeof import('jspdf-autotable').default;
  fonts: typeof import('../lib/pdfFonts');
} | null = null;
async function loadPdfLibs() {
  if (pdfLibs) return pdfLibs;
  const [a, b, c] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('../lib/pdfFonts')]);
  pdfLibs = { JsPDF: a.jsPDF, autoTable: b.default, fonts: c };
  return pdfLibs;
}
function reportPdfError(e: unknown) {
  console.error('[PDF]', e);
  try {
    window.dispatchEvent(new CustomEvent('app-file-error', { detail: 'PDF raporu oluşturulamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.' }));
  } catch {}
}
import { computeTargetDays, targetDayLabel, gunHedefi } from './targetDays';
import type { TargetDayStatus, TargetDaysResult } from './targetDays';
import {
  MIDDLE_SCHOOL_SUBJECTS,
  HIGH_SCHOOL_SUBJECTS,
  getStudentSchoolLevel,
  getStudentQuestionSubjects,
  detectSchoolLevelFromGrade,
} from '../constants/schoolConstants';

export {
  MIDDLE_SCHOOL_SUBJECTS,
  HIGH_SCHOOL_SUBJECTS,
  getStudentSchoolLevel,
  getStudentQuestionSubjects,
  detectSchoolLevelFromGrade,
};

export const DEFAULT_SUBJECTS = [
  'Türkçe',
  'Matematik',
  'Fen Bilimleri',
  'Sosyal Bilgiler',
  'T.C. İnkılap Tarihi',
  'Türk Dili ve Edebiyatı',
  'Geometri',
  'Fizik',
  'Kimya',
  'Biyoloji',
  'Tarih',
  'Coğrafya',
  'Felsefe',
  'Din Kültürü',
  'İngilizce',
];

export const TURKISH_DAYS = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
];

export const TURKISH_DAYS_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export const TURKISH_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

// Aşama 540: doğru/yanlış TEK YERDEN. Doğru ya da yanlış girilmemiş ders satırı "sonucu girilmemiş" sayılır;
// boş = yalnız sonucu girilen satırlarda soru − doğru − yanlış (eskiden sonuçsuz sorular "boş" görünüyordu: 503 soruda 479 boş).
export interface SoruSonucu {
  soru: number;
  sonuclu: number; // doğru/yanlışı girilen soru
  dogru: number;
  yanlis: number;
  bos: number;
  sonucsuz: number; // doğru/yanlışı girilmeyen soru
}
export const bosSonuc = (): SoruSonucu => ({ soru: 0, sonuclu: 0, dogru: 0, yanlis: 0, bos: 0, sonucsuz: 0 });
export function girdiSonucu(e: { questionCount?: number; correctCount?: number; wrongCount?: number }): SoruSonucu {
  const q = Math.max(0, Number(e.questionCount) || 0);
  const c = Math.max(0, Number(e.correctCount) || 0);
  const w = Math.max(0, Number(e.wrongCount) || 0);
  if (c + w <= 0) return { soru: q, sonuclu: 0, dogru: 0, yanlis: 0, bos: 0, sonucsuz: q };
  return { soru: q, sonuclu: q, dogru: c, yanlis: w, bos: Math.max(0, q - c - w), sonucsuz: 0 };
}
export function sonucTopla(hedef: SoruSonucu, x: SoruSonucu): SoruSonucu {
  hedef.soru += x.soru;
  hedef.sonuclu += x.sonuclu;
  hedef.dogru += x.dogru;
  hedef.yanlis += x.yanlis;
  hedef.bos += x.bos;
  hedef.sonucsuz += x.sonucsuz;
  return hedef;
}
export function kayitSonucu(log: Pick<StudentQuestionLog, 'entries'>): SoruSonucu {
  const t = bosSonuc();
  for (const e of Array.isArray(log.entries) ? log.entries : []) sonucTopla(t, girdiSonucu(e));
  return t;
}

export interface DayQuestionSummary {
  dateStr: string; // YYYY-MM-DD
  dayName: string; // 'Pazartesi', etc.
  dayShortName: string; // 'Pzt'
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalEmpty: number;
  totalScored: number; // Aşama 540: doğru/yanlışı girilen soru
  hasSolved: boolean;
  subjectsText: string;
  subjects: { subject: string; count: number; correct?: number; wrong?: number }[];
}

export interface WeeklyAnalytics {
  studentId: string;
  studentName: string;
  className: string;
  weekLabel: string;
  startDateStr: string;
  endDateStr: string;
  days: DayQuestionSummary[];
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalEmpty: number;
  totalScored: number; // Aşama 540
  accuracyPercentage: number;
  dailyAverage: number;
  solvedDaysCount: number;
  unsolvedDays: string[]; // ["Çarşamba", "Pazar"]
  unsolvedDaysCount: number;
  subjectBreakdown: { subject: string; count: number; percentage: number }[];
  previousWeekTotal: number;
  weeklyDifference: number;
  weeklyGrowthRate: number;
  statusAssessment: {
    trend: 'up' | 'stable' | 'down';
    badgeText: string;
    badgeClass: string;
    reportSummary: string;
  };
}

export interface WeekInMonthSummary {
  weekIndex: number;
  weekLabel: string;
  startDateStr: string;
  endDateStr: string;
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalEmpty: number; // Aşama 540
  totalScored: number;
  activeDaysCount: number;
  topSubject: string;
}

export interface MonthlyAnalytics {
  studentId: string;
  studentName: string;
  className: string;
  monthLabel: string;
  year: number;
  month: number;
  weeks: WeekInMonthSummary[];
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalEmpty: number;
  totalScored: number; // Aşama 540
  weeklyAverage: number;
  activeDaysCount: number;
  subjectBreakdown: { subject: string; count: number; percentage: number }[];
  previousMonthTotal: number;
  monthlyDifference: number;
  monthlyGrowthRate: number;
  statusAssessment: {
    trend: 'up' | 'stable' | 'down';
    badgeText: string;
    badgeClass: string;
    reportSummary: string;
  };
}

/**
 * Format a Date object as YYYY-MM-DD in local time
 */
export function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Format date in Turkish (e.g., "15 Eylül 2026")
 */
export function formatTurkishDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  return `${d} ${TURKISH_MONTHS[m] || ''} ${y}`;
}

/**
 * Returns the Monday of the week for a given Date
 */
/**
 * Aşama 43: haftanın verilen günden (0 = Pazar … 1 = Pazartesi … 6 = Cumartesi) başladığı hafta başlangıcı.
 * Öğrencinin haftası, öğretmenin haftalık planı hangi günden başlıyorsa o günden başlar
 * (dataService.getStudentWeekStartDay). Plan yoksa Pazartesi (getMondayOfWeek ile aynı).
 */
export function getWeekStartOf(d: Date, startDay: number = 1): Date {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  const sd = Number.isInteger(startDay) && startDay >= 0 && startDay <= 6 ? startDay : 1;
  const back = (date.getDay() - sd + 7) % 7;
  date.setDate(date.getDate() - back);
  return date;
}
/** Tarihin Türkçe gün adı (Pazartesi …) ve kısa adı (Pzt …) — haftanın başladığı günden bağımsız */
export const turkishDayNameOf = (d: Date) => TURKISH_DAYS[(d.getDay() + 6) % 7];
export const turkishDayShortOf = (d: Date) => TURKISH_DAYS_SHORT[(d.getDay() + 6) % 7];

export function getMondayOfWeek(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay(); // 0 is Sunday
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setDate(diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

/**
 * Computes weekly analytics for a given student and week offset (0 = current week, -1 = last week, etc.)
 */
export function computeWeeklyAnalytics(
  logs: StudentQuestionLog[],
  studentId: string,
  studentName: string,
  className: string,
  targetDate: Date = new Date(),
  weekStartDay: number = 1 // Aşama 43: öğrencinin haftası planın başladığı günden başlar
): WeeklyAnalytics {
  const monday = getWeekStartOf(targetDate, weekStartDay); // (adı eski: haftanın İLK günü)
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const prevMonday = new Date(monday);
  prevMonday.setDate(monday.getDate() - 7);
  const prevSunday = new Date(monday);
  prevSunday.setDate(monday.getDate() - 1);

  const startDateStr = formatDateISO(monday);
  const endDateStr = formatDateISO(sunday);
  const prevStartStr = formatDateISO(prevMonday);
  const prevEndStr = formatDateISO(prevSunday);

  // Student specific logs
  const studentLogs = logs.filter((l) => l.studentId === studentId);

  // Map each day of the week
  const days: DayQuestionSummary[] = [];
  const unsolvedDays: string[] = [];
  let totalQuestions = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalEmpty = 0;
  let totalScored = 0;
  const subjectMap = new Map<string, number>();

  for (let i = 0; i < 7; i++) {
    const curDate = new Date(monday);
    curDate.setDate(monday.getDate() + i);
    const curDateStr = formatDateISO(curDate);
    const dayName = turkishDayNameOf(curDate);
    const dayShortName = turkishDayShortOf(curDate);

    // Find logs for this date
    const dayLogs = studentLogs.filter((l) => l.date === curDateStr);
    let dayTotal = 0;
    let dayCorrect = 0;
    let dayWrong = 0;
    let dayEmpty = 0;
    let dayScored = 0;
    const daySubjects: { subject: string; count: number; correct?: number; wrong?: number }[] = [];

    dayLogs.forEach((l) => {
      dayTotal += l.totalQuestions || 0;
      const r = kayitSonucu(l); // Aşama 540
      dayCorrect += r.dogru;
      dayWrong += r.yanlis;
      dayEmpty += r.bos;
      dayScored += r.sonuclu;

      l.entries.forEach((e) => {
        if (e.questionCount > 0) {
          daySubjects.push({
            subject: e.subject,
            count: e.questionCount,
            correct: e.correctCount,
            wrong: e.wrongCount,
          });
          const curr = subjectMap.get(e.subject) || 0;
          subjectMap.set(e.subject, curr + e.questionCount);
        }
      });
    });

    totalQuestions += dayTotal;
    totalCorrect += dayCorrect;
    totalWrong += dayWrong;
    totalEmpty += dayEmpty;
    totalScored += dayScored;

    const hasSolved = dayTotal > 0;
    if (!hasSolved) {
      unsolvedDays.push(dayName);
    }

    const subjectsText = daySubjects.length > 0
      ? daySubjects.map((s) => `${s.subject}: ${s.count}`).join(', ')
      : 'Soru çözülmedi';

    days.push({
      dateStr: curDateStr,
      dayName,
      dayShortName,
      totalQuestions: dayTotal,
      totalCorrect: dayCorrect,
      totalWrong: dayWrong,
      totalEmpty: dayEmpty,
      totalScored: dayScored,
      hasSolved,
      subjectsText,
      subjects: daySubjects,
    });
  }

  // Previous week calculation
  let previousWeekTotal = 0;
  studentLogs
    .filter((l) => l.date >= prevStartStr && l.date <= prevEndStr)
    .forEach((l) => {
      previousWeekTotal += l.totalQuestions || 0;
    });

  const weeklyDifference = totalQuestions - previousWeekTotal;
  const weeklyGrowthRate = previousWeekTotal > 0
    ? Math.round(((totalQuestions - previousWeekTotal) / previousWeekTotal) * 100)
    : totalQuestions > 0 ? 100 : 0;

  const solvedDaysCount = days.filter((d) => d.hasSolved).length;
  const dailyAverage = Math.round((totalQuestions / 7) * 10) / 10;
  const accuracyPercentage = totalQuestions > 0 && (totalCorrect + totalWrong > 0)
    ? Math.round((totalCorrect / (totalCorrect + totalWrong)) * 100)
    : 0;

  // Subject breakdown sorted by count
  const subjectBreakdown: { subject: string; count: number; percentage: number }[] = [];
  subjectMap.forEach((count, subject) => {
    subjectBreakdown.push({
      subject,
      count,
      percentage: totalQuestions > 0 ? Math.round((count / totalQuestions) * 100) : 0,
    });
  });
  subjectBreakdown.sort((a, b) => b.count - a.count);

  // Status assessment
  let trend: 'up' | 'stable' | 'down' = 'stable';
  let badgeText = 'İstikrarlı Çalışma';
  let badgeClass = 'bg-info/15 text-info-fg border-info/30';
  let reportSummary = '';

  if (previousWeekTotal === 0) {
    // Önceki haftada kayıt yoksa yüzde hesaplanmaz (Aşama 10b: "+%100" yanıltıcıydı)
    if (totalQuestions === 0) {
      trend = 'stable';
      badgeText = 'Kayıt Yok';
      badgeClass = 'bg-slate-500/15 text-slate-300 border-slate-500/30';
      reportSummary = 'Bu hafta ve önceki hafta için soru kaydı bulunmuyor.';
    } else {
      trend = 'up';
      badgeText = 'Önceki haftada kayıt yok';
      badgeClass = 'bg-info/15 text-info-fg border-info/30';
      reportSummary = `Öğrenci bu hafta ${solvedDaysCount} gün çalışarak toplam ${totalQuestions} soru çözdü. Önceki haftada soru kaydı olmadığı için karşılaştırma yapılamıyor.`;
    }
  } else if (totalQuestions === 0) {
    trend = 'down';
    badgeText = 'Bu hafta kayıt yok';
    badgeClass = 'bg-warning/15 text-warning-fg border-warning/30';
    reportSummary = `Bu hafta soru kaydı yok; önceki hafta ${previousWeekTotal} soru çözülmüştü. Düzenli günlük çalışmaya dönülmesi önerilir.`;
  } else if (weeklyDifference > 20 || weeklyGrowthRate >= 15) {
    trend = 'up';
    badgeText = `Yükselen Başarı (+%${weeklyGrowthRate})`;
    badgeClass = 'bg-success-soft text-success-fg border-success/30';
    reportSummary = `Öğrenci bu hafta önceki haftaya göre ${Math.abs(weeklyDifference)} soru (+%${weeklyGrowthRate}) daha fazla çözdü. Soru çözme temposu yükseliyor.`;
  } else if (weeklyDifference < -20 || weeklyGrowthRate <= -15) {
    trend = 'down';
    badgeText = `Hacim Düşüşü (-%${Math.abs(weeklyGrowthRate)})`;
    badgeClass = 'bg-warning/15 text-warning-fg border-warning/30';
    reportSummary = `Öğrencinin haftalık soru sayısı önceki haftaya göre ${Math.abs(weeklyDifference)} soru (-%${Math.abs(weeklyGrowthRate)}) azaldı. Soru çözülmeyen günlerin azaltılması ve düzenli günlük çalışma önerilir.`;
  } else {
    trend = 'stable';
    badgeText = 'Dengeli & İstikrarlı Süreç';
    badgeClass = 'bg-brand/15 text-brand-fg border-brand/30';
    reportSummary = `Öğrenci bu hafta önceki haftayla dengeli bir çalışma temposu sergilemiştir (Haftalık değişim: ${weeklyDifference >= 0 ? '+' : ''}${weeklyDifference} soru). Haftalık çalışma disiplini korunmakta olup başarı istikrarı devam etmektedir.`;
  }

  const weekLabel = `${formatTurkishDate(startDateStr)} - ${formatTurkishDate(endDateStr)}`;

  return {
    studentId,
    studentName,
    className,
    weekLabel,
    startDateStr,
    endDateStr,
    days,
    totalQuestions,
    totalCorrect,
    totalWrong,
    totalEmpty,
    totalScored,
    accuracyPercentage,
    dailyAverage,
    solvedDaysCount,
    unsolvedDays,
    unsolvedDaysCount: unsolvedDays.length,
    subjectBreakdown,
    previousWeekTotal,
    weeklyDifference,
    weeklyGrowthRate,
    statusAssessment: {
      trend,
      badgeText,
      badgeClass,
      reportSummary,
    },
  };
}

/**
 * Computes monthly analytics for a given student and year/month
 */
export function computeMonthlyAnalytics(
  logs: StudentQuestionLog[],
  studentId: string,
  studentName: string,
  className: string,
  year: number,
  month: number // 0-11
): MonthlyAnalytics {
  const monthName = TURKISH_MONTHS[month];
  const monthLabel = `${monthName} ${year}`;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthStartStr = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const monthEndStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

  // Previous month calculation
  const prevMonthDate = new Date(year, month - 1, 1);
  const prevYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth();
  const prevDaysInMonth = new Date(prevYear, prevMonth + 1, 0).getDate();
  const prevMonthStartStr = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}-01`;
  const prevMonthEndStr = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}-${String(prevDaysInMonth).padStart(2, '0')}`;

  const studentLogs = logs.filter((l) => l.studentId === studentId);

  // Divide month into roughly 4-5 weekly periods
  const weeks: WeekInMonthSummary[] = [];
  const weekRanges = [
    { index: 1, start: 1, end: 7, label: '1. Hafta (1-7 ' + monthName + ')' },
    { index: 2, start: 8, end: 14, label: '2. Hafta (8-14 ' + monthName + ')' },
    { index: 3, start: 15, end: 21, label: '3. Hafta (15-21 ' + monthName + ')' },
    { index: 4, start: 22, end: 28, label: '4. Hafta (22-28 ' + monthName + ')' },
  ];

  if (daysInMonth > 28) {
    weekRanges.push({
      index: 5,
      start: 29,
      end: daysInMonth,
      label: `5. Hafta (29-${daysInMonth} ${monthName})`,
    });
  }

  let totalQuestions = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalEmpty = 0;
  let totalScored = 0;
  const activeDatesSet = new Set<string>();
  const subjectMap = new Map<string, number>();

  weekRanges.forEach((range) => {
    const sStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(range.start).padStart(2, '0')}`;
    const eStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(range.end).padStart(2, '0')}`;

    const rangeLogs = studentLogs.filter((l) => l.date >= sStr && l.date <= eStr);
    let wTotal = 0;
    let wCorrect = 0;
    let wWrong = 0;
    let wEmpty = 0;
    let wScored = 0;
    const wActiveDays = new Set<string>();
    const wSubjectMap = new Map<string, number>();

    rangeLogs.forEach((l) => {
      wTotal += l.totalQuestions || 0;
      const r = kayitSonucu(l); // Aşama 540
      wCorrect += r.dogru;
      wWrong += r.yanlis;
      wEmpty += r.bos;
      wScored += r.sonuclu;
      if (l.totalQuestions > 0) {
        wActiveDays.add(l.date);
        activeDatesSet.add(l.date);
      }

      l.entries.forEach((e) => {
        if (e.questionCount > 0) {
          const wCurr = wSubjectMap.get(e.subject) || 0;
          wSubjectMap.set(e.subject, wCurr + e.questionCount);
          const mCurr = subjectMap.get(e.subject) || 0;
          subjectMap.set(e.subject, mCurr + e.questionCount);
        }
      });
    });

    totalQuestions += wTotal;
    totalCorrect += wCorrect;
    totalWrong += wWrong;
    totalEmpty += wEmpty;
    totalScored += wScored;

    let topSubject = '—';
    let topSubjectCount = 0;
    wSubjectMap.forEach((c, sub) => {
      if (c > topSubjectCount) {
        topSubjectCount = c;
        topSubject = sub;
      }
    });

    weeks.push({
      weekIndex: range.index,
      weekLabel: range.label,
      startDateStr: sStr,
      endDateStr: eStr,
      totalQuestions: wTotal,
      totalCorrect: wCorrect,
      totalWrong: wWrong,
      totalEmpty: wEmpty,
      totalScored: wScored,
      activeDaysCount: wActiveDays.size,
      topSubject,
    });
  });

  // Previous month total
  let previousMonthTotal = 0;
  studentLogs
    .filter((l) => l.date >= prevMonthStartStr && l.date <= prevMonthEndStr)
    .forEach((l) => {
      previousMonthTotal += l.totalQuestions || 0;
    });

  const monthlyDifference = totalQuestions - previousMonthTotal;
  const monthlyGrowthRate = previousMonthTotal > 0
    ? Math.round(((totalQuestions - previousMonthTotal) / previousMonthTotal) * 100)
    : totalQuestions > 0 ? 100 : 0;

  const weeklyAverage = weeks.length > 0 ? Math.round(totalQuestions / weeks.length) : 0;

  // Subject breakdown sorted
  const subjectBreakdown: { subject: string; count: number; percentage: number }[] = [];
  subjectMap.forEach((count, subject) => {
    subjectBreakdown.push({
      subject,
      count,
      percentage: totalQuestions > 0 ? Math.round((count / totalQuestions) * 100) : 0,
    });
  });
  subjectBreakdown.sort((a, b) => b.count - a.count);

  let trend: 'up' | 'stable' | 'down' = 'stable';
  let badgeText = 'İstikrarlı Aylık Performans';
  let badgeClass = 'bg-info/15 text-info-fg border-info/30';
  let reportSummary = '';

  if (previousMonthTotal === 0) {
    if (totalQuestions === 0) {
      trend = 'stable';
      badgeText = 'Kayıt Yok';
      badgeClass = 'bg-slate-500/15 text-slate-300 border-slate-500/30';
      reportSummary = 'Bu ay ve önceki ay için soru kaydı bulunmuyor.';
    } else {
      trend = 'up';
      badgeText = 'Önceki ayda kayıt yok';
      badgeClass = 'bg-info/15 text-info-fg border-info/30';
      reportSummary = `Öğrenci bu ay ${activeDatesSet.size} gün çalışarak toplam ${totalQuestions} soru çözdü. Önceki ayda soru kaydı olmadığı için karşılaştırma yapılamıyor.`;
    }
  } else if (totalQuestions === 0) {
    trend = 'down';
    badgeText = 'Bu ay kayıt yok';
    badgeClass = 'bg-warning/15 text-warning-fg border-warning/30';
    reportSummary = `Bu ay soru kaydı yok; önceki ay ${previousMonthTotal} soru çözülmüştü.`;
  } else if (monthlyDifference > 80 || monthlyGrowthRate >= 15) {
    trend = 'up';
    badgeText = `Aylık Artış (+%${monthlyGrowthRate})`;
    badgeClass = 'bg-success-soft text-success-fg border-success/30';
    reportSummary = `Öğrenci bu ay önceki aya göre ${Math.abs(monthlyDifference)} soru (+%${monthlyGrowthRate}) daha fazla çözdü. Soru çözme temposu yükseliyor.`;
  } else if (monthlyDifference < -80 || monthlyGrowthRate <= -15) {
    trend = 'down';
    badgeText = `Aylık Düşüş (-%${Math.abs(monthlyGrowthRate)})`;
    badgeClass = 'bg-warning/15 text-warning-fg border-warning/30';
    reportSummary = `Öğrencinin aylık soru sayısı önceki aya göre ${Math.abs(monthlyDifference)} soru (-%${Math.abs(monthlyGrowthRate)}) azaldı. Haftalık çalışma planının gözden geçirilmesi önerilir.`;
  } else {
    trend = 'stable';
    badgeText = 'Dengeli & İstikrarlı Süreç';
    badgeClass = 'bg-brand/15 text-brand-fg border-brand/30';
    reportSummary = `Öğrencinin aylık soru çözme performansı önceki ay ile dengeli ve istikrarlı düzeydedir (Aylık fark: ${monthlyDifference >= 0 ? '+' : ''}${monthlyDifference} soru). Düzenli test çözme disiplini korunmaktadır.`;
  }

  return {
    studentId,
    studentName,
    className,
    monthLabel,
    year,
    month,
    weeks,
    totalQuestions,
    totalCorrect,
    totalWrong,
    totalEmpty,
    totalScored,
    weeklyAverage,
    activeDaysCount: activeDatesSet.size,
    subjectBreakdown,
    previousMonthTotal,
    monthlyDifference,
    monthlyGrowthRate,
    statusAssessment: {
      trend,
      badgeText,
      badgeClass,
      reportSummary,
    },
  };
}

/**
 * Yedek: Türkçe yazı tipi PDF'e gömülemezse (registerTurkishPdfFont false dönerse) metni
 * standart Helvetica'nın basabileceği ASCII karakterlere çevirir. Normalde kullanılmaz.
 */
export function sanitizeForPdf(str: string | undefined | null): string {
  if (!str) return '';
  return String(str)
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'C')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'O')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'U')
    .replace(/â/g, 'a')
    .replace(/Â/g, 'A')
    .replace(/î/g, 'i')
    .replace(/Î/g, 'I')
    .replace(/û/g, 'u')
    .replace(/Û/g, 'U')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/•/g, '-')
    .replace(/[^\x20-\x7E\n\r]/g, '')
    .trim();
}

// ============================================================================
// PDF RAPORLARI (Aşama 10b)
// Türkçe yazı tipi gömülür (lib/pdfFonts); yüklenemezse Helvetica + sanitizeForPdf kullanılır.
// Öğretmen hedefleri utils/targetDays ile ekrandakiyle aynı şekilde hesaplanır.
// ============================================================================

type RGB = [number, number, number];
// Aşama 540: rapor renkleri sitenin Odak renkleri (lacivert yazı, indigo vurgu)
const PDF_INK: RGB = [15, 23, 42];
const PDF_TEXT: RGB = [51, 65, 85];
const PDF_MUTED: RGB = [91, 102, 121];
const PDF_LINE: RGB = [226, 231, 240];
const PDF_SOFT: RGB = [243, 245, 249];
const PDF_ACCENT: RGB = [79, 70, 229];
const PDF_ACCENT_SOFT: RGB = [238, 240, 255];
const PDF_OK: RGB = [15, 122, 84];
const PDF_WARN: RGB = [178, 81, 9];
const PDF_BAD: RGB = [190, 18, 60];
const PDF_NAVY: RGB = [15, 23, 42];

// Gömülü yazı tipinde bulunan karakterler dışındakiler (emoji, ✓, ★ vb.) PDF'te kutu olarak çıkmasın diye atılır
const PDF_UNSUPPORTED_CHARS =
  /[^\n\x20-\x7E -ſ–—‘’“”•…←→−≤≥]/g;

export function cleanForPdfFont(str: unknown): string {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(PDF_UNSUPPORTED_CHARS, '')
    .replace(/[  ]{2,}/g, ' ')
    .trim();
}

interface PdfKit {
  doc: jsPDF;
  F: string;
  t: (s: unknown) => string;
  pageW: number;
  pageH: number;
  M: number;
  W: number;
  y: number;
  top: number;
  bottom: number;
}

function createPdfKit(): PdfKit {
  const libs = pdfLibs!;
  const doc = new libs.JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const fontOk = libs.fonts.registerTurkishPdfFont(doc);
  const F = fontOk ? libs.fonts.PDF_FONT : 'helvetica';
  doc.setFont(F, 'normal');
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 14;
  return {
    doc,
    F,
    t: fontOk ? cleanForPdfFont : (s: unknown) => sanitizeForPdf(s === undefined || s === null ? '' : String(s)),
    pageW,
    pageH,
    M,
    W: pageW - M * 2,
    y: M,
    top: 18,
    bottom: pageH - 16,
  };
}

function pdfFont(k: PdfKit, style: 'normal' | 'bold', size: number, color: RGB = PDF_TEXT) {
  k.doc.setFont(k.F, style);
  k.doc.setFontSize(size);
  k.doc.setTextColor(color[0], color[1], color[2]);
}

function ensureSpace(k: PdfKit, h: number) {
  if (k.y + h > k.bottom) {
    k.doc.addPage();
    k.y = k.top;
  }
}

function paragraph(
  k: PdfKit,
  text: string,
  opts: { size?: number; color?: RGB; bold?: boolean; gap?: number; indent?: number } = {}
) {
  const size = opts.size ?? 8.5;
  const indent = opts.indent ?? 0;
  const lineH = size * 0.3528 * 1.4;
  pdfFont(k, opts.bold ? 'bold' : 'normal', size, opts.color ?? PDF_TEXT);
  const lines: string[] = k.doc.splitTextToSize(k.t(text), k.W - indent);
  for (const ln of lines) {
    ensureSpace(k, lineH);
    k.doc.text(ln, k.M + indent, k.y + lineH * 0.75);
    k.y += lineH;
  }
  k.y += opts.gap ?? 1.5;
}

function pdfTable(k: PdfKit, opts: UserOptions, gapAfter = 5) {
  pdfLibs!.autoTable(k.doc, {
    startY: k.y,
    margin: { left: k.M, right: k.M, top: k.top, bottom: k.pageH - k.bottom },
    theme: 'grid',
    ...opts,
    styles: {
      font: k.F,
      fontSize: 7.8,
      cellPadding: 1.5,
      textColor: PDF_TEXT,
      lineColor: PDF_LINE,
      lineWidth: 0.15,
      valign: 'middle',
      ...(opts.styles || {}),
    },
    headStyles: {
      font: k.F,
      fillColor: PDF_ACCENT_SOFT,
      textColor: PDF_INK,
      fontStyle: 'bold',
      ...(opts.headStyles || {}),
    },
  });
  k.y = ((k.doc as any).lastAutoTable?.finalY ?? k.y) + gapAfter;
}

const nowTr = () => {
  const d = new Date();
  return {
    date: d.toLocaleDateString('tr-TR'),
    dateTime: `${d.toLocaleDateString('tr-TR')} ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`,
  };
};

const parseYmdLocal = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
};

// "28 Eylül – 4 Ekim 2026", "1 – 7 Mayıs 2026"
function formatTurkishRange(a: string, b: string): string {
  const pa = parseYmdLocal(a);
  const pb = parseYmdLocal(b);
  if (!pa || !pb) return `${a || ''} – ${b || ''}`;
  if (pa.y !== pb.y) return `${formatTurkishDate(a)} – ${formatTurkishDate(b)}`;
  if (pa.m === pb.m) return pa.d === pb.d ? formatTurkishDate(a) : `${pa.d} – ${pb.d} ${TURKISH_MONTHS[pb.m]} ${pb.y}`;
  return `${pa.d} ${TURKISH_MONTHS[pa.m]} – ${pb.d} ${TURKISH_MONTHS[pb.m]} ${pb.y}`;
}

const fmtNum = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
const accuracyOf = (correct: number, wrong: number) =>
  correct + wrong > 0 ? `%${Math.round((correct / (correct + wrong)) * 100)}` : '–';
const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

interface PdfSubjectStat {
  subject: string;
  count: number;
  sonuc: SoruSonucu; // Aşama 540: doğru/yanlış tek yerden (girdiSonucu)
  topics: string[];
}

// Dönemdeki ders bazlı sonuçlar, çalışılan konular ve öğrenci notları
function collectPeriodDetails(
  logs: StudentQuestionLog[] | undefined,
  studentId: string,
  start: string,
  end: string
): { subjects: PdfSubjectStat[]; notes: { date: string; text: string }[] } | null {
  if (!logs) return null;
  const map = new Map<string, PdfSubjectStat>();
  const topicKeys = new Map<string, Set<string>>();
  const notes: { date: string; text: string }[] = [];
  const own = logs
    .filter((l) => l.studentId === studentId && l.date >= start && l.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const l of own) {
    for (const e of Array.isArray(l.entries) ? l.entries : []) {
      const q = Number(e.questionCount) || 0;
      if (q <= 0) continue;
      const key = e.subject || 'Diğer';
      let s = map.get(key);
      if (!s) {
        s = { subject: key, count: 0, sonuc: bosSonuc(), topics: [] };
        map.set(key, s);
        topicKeys.set(key, new Set());
      }
      s.count += q;
      sonucTopla(s.sonuc, girdiSonucu(e));
      const topic = String(e.topic || '').replace(/\s+/g, ' ').trim();
      if (topic) {
        for (const part of topic.split(/\s*,\s*/)) {
          const tk = part.toLocaleLowerCase('tr');
          const seen = topicKeys.get(key)!;
          if (part && !seen.has(tk)) {
            seen.add(tk);
            s.topics.push(part);
          }
        }
      }
    }
    const note = String(l.notes || '').replace(/\s+/g, ' ').trim();
    if (note) notes.push({ date: l.date, text: note });
  }
  return { subjects: [...map.values()].sort((a, b) => b.count - a.count), notes };
}

function topicsText(topics: string[]): string {
  if (!topics.length) return '–';
  const shown = topics.slice(0, 4).map((x) => truncate(x, 28));
  return shown.join(', ') + (topics.length > 4 ? ` +${topics.length - 4}` : '');
}

// "22 D · 2 Y" — doğru/yanlış girilmemişse "–"
const dyText = (r: Pick<SoruSonucu, 'sonuclu' | 'dogru' | 'yanlis' | 'bos'>) =>
  r.sonuclu > 0 ? `${r.dogru} D · ${r.yanlis} Y${r.bos > 0 ? ` · ${r.bos} B` : ''}` : '–';

// ---------------------------------------------------------------------------
// Aşama 540: rapor iskeleti (lacivert kapak şeridi, eşit kartlar, sonuç çubuğu, sade tablolar)
// ---------------------------------------------------------------------------

function drawCover(k: PdfKit, o: { kind: string; name: string; meta: string; period: string; generatedAt: string }) {
  const { doc } = k;
  const h = 33;
  doc.setFillColor(...PDF_NAVY);
  doc.rect(0, 0, k.pageW, h, 'F');
  doc.setFillColor(...PDF_ACCENT);
  doc.rect(0, h, k.pageW, 0.9, 'F');
  pdfFont(k, 'bold', 7.2, [165, 180, 252]);
  doc.setCharSpace(0.6);
  doc.text(k.t(o.kind.toLocaleUpperCase('tr-TR')), k.M, 10.5);
  doc.setCharSpace(0);
  pdfFont(k, 'bold', 18, [255, 255, 255]);
  doc.text((doc.splitTextToSize(k.t(o.name), k.W - 72) as string[])[0] || '', k.M, 20);
  pdfFont(k, 'normal', 9, [203, 213, 225]);
  doc.text(k.t(o.meta), k.M, 26.5);
  pdfFont(k, 'bold', 11, [255, 255, 255]);
  doc.text(k.t(o.period), k.pageW - k.M, 20, { align: 'right' });
  pdfFont(k, 'normal', 7.2, [148, 163, 184]);
  doc.text(k.t(`Oluşturulma ${o.generatedAt}`), k.pageW - k.M, 26.5, { align: 'right' });
  k.y = h + 7;
}

interface KpiCard {
  label: string;
  value: string;
  sub: string;
  tone?: RGB;
}
function drawKpiCards(k: PdfKit, cards: KpiCard[]) {
  const gap = 3;
  const n = cards.length;
  const w = (k.W - gap * (n - 1)) / n;
  const h = 21;
  cards.forEach((c, i) => {
    const x = k.M + i * (w + gap);
    k.doc.setFillColor(255, 255, 255);
    k.doc.setDrawColor(...PDF_LINE);
    k.doc.setLineWidth(0.3);
    k.doc.roundedRect(x, k.y, w, h, 2.2, 2.2, 'FD');
    pdfFont(k, 'normal', 7.2, PDF_MUTED);
    k.doc.text(k.t(c.label), x + 4, k.y + 5.6);
    pdfFont(k, 'bold', 17, c.tone || PDF_INK);
    k.doc.text(k.t(c.value), x + 4, k.y + 13.4);
    pdfFont(k, 'normal', 7, PDF_MUTED);
    k.doc.text((k.doc.splitTextToSize(k.t(c.sub), w - 7) as string[])[0] || '', x + 4, k.y + 18);
  });
  k.y += h + 5;
}

// Doğru / Yanlış / Boş / Sonucu girilmeyen — tek çubuk + açıklama
function drawResultBar(k: PdfKit, r: SoruSonucu) {
  if (r.soru <= 0) return;
  ensureSpace(k, 20);
  pdfFont(k, 'bold', 8.5, PDF_INK);
  k.doc.text(k.t('Soru Sonuçları'), k.M, k.y + 3);
  const acc = accuracyOf(r.dogru, r.yanlis);
  pdfFont(k, 'normal', 7.5, PDF_MUTED);
  k.doc.text(
    k.t(r.sonuclu > 0 ? `${r.soru} sorunun ${r.sonuclu} tanesinde doğru / yanlış girildi · doğruluk ${acc}` : 'Doğru / yanlış girilmedi'),
    k.pageW - k.M,
    k.y + 3,
    { align: 'right' }
  );
  k.y += 5.5;
  const parts: { n: number; color: RGB; label: string }[] = [
    { n: r.dogru, color: PDF_OK, label: 'Doğru' },
    { n: r.yanlis, color: PDF_BAD, label: 'Yanlış' },
    { n: r.bos, color: [148, 163, 184], label: 'Boş' },
    { n: r.sonucsuz, color: [226, 231, 240], label: 'Sonucu Girilmeyen' },
  ];
  const H = 3.6;
  k.doc.setFillColor(...PDF_SOFT);
  k.doc.roundedRect(k.M, k.y, k.W, H, 1.2, 1.2, 'F');
  let x = k.M;
  for (const p of parts) {
    if (p.n <= 0) continue;
    const w = (p.n / r.soru) * k.W;
    k.doc.setFillColor(...p.color);
    k.doc.rect(x, k.y, Math.max(w, 0.6), H, 'F');
    x += w;
  }
  k.y += H + 4;
  let lx = k.M;
  for (const p of parts) {
    k.doc.setFillColor(...p.color);
    k.doc.roundedRect(lx, k.y - 2.3, 2.6, 2.6, 0.6, 0.6, 'F');
    pdfFont(k, 'normal', 7.5, PDF_TEXT);
    k.doc.text(k.t(p.label), lx + 4, k.y);
    const lw = k.doc.getTextWidth(k.t(p.label)) + 1.4;
    pdfFont(k, 'bold', 7.5, PDF_INK);
    k.doc.text(String(p.n), lx + 4 + lw, k.y);
    lx += 4 + lw + k.doc.getTextWidth(String(p.n)) + 8;
  }
  k.y += 6;
}

function sectionHead(k: PdfKit, text: string, right = '', minFollow = 22) {
  ensureSpace(k, 10 + minFollow);
  k.y += 1;
  pdfFont(k, 'bold', 11, PDF_INK);
  k.doc.text(k.t(text), k.M, k.y + 4);
  if (right) {
    pdfFont(k, 'normal', 7.5, PDF_MUTED);
    k.doc.text(k.t(right), k.pageW - k.M, k.y + 4, { align: 'right' });
  }
  k.doc.setDrawColor(...PDF_LINE);
  k.doc.setLineWidth(0.3);
  k.doc.line(k.M, k.y + 6.5, k.pageW - k.M, k.y + 6.5);
  k.doc.setFillColor(...PDF_ACCENT);
  k.doc.rect(k.M, k.y + 6, 10, 1, 'F');
  k.y += 10;
}

function bulletList(k: PdfKit, items: string[]) {
  const size = 8.6;
  const lineH = size * 0.3528 * 1.45;
  for (const it of items) {
    pdfFont(k, 'normal', size, PDF_TEXT);
    const lines: string[] = k.doc.splitTextToSize(k.t(it), k.W - 6);
    ensureSpace(k, lines.length * lineH + 1);
    k.doc.setFillColor(...PDF_ACCENT);
    k.doc.circle(k.M + 1.2, k.y + lineH * 0.55, 0.7, 'F');
    lines.forEach((ln, i) => k.doc.text(ln, k.M + 5, k.y + lineH * 0.75 + i * lineH));
    k.y += lines.length * lineH + 1.2;
  }
  k.y += 2;
}

// Sade tablo: yalnız yatay çizgiler, açık başlık, son satır isteğe bağlı toplam
function cleanTable(k: PdfKit, opts: UserOptions & { totalRow?: boolean }, gapAfter = 5) {
  const { totalRow, ...rest } = opts;
  const userParse = rest.didParseCell;
  pdfTable(
    k,
    {
      theme: 'plain',
      ...rest,
      styles: { fontSize: 7.8, cellPadding: { top: 1.9, bottom: 1.9, left: 1.6, right: 1.6 }, lineColor: PDF_LINE, lineWidth: 0, ...(rest.styles || {}) },
      headStyles: { fillColor: PDF_SOFT, textColor: PDF_MUTED, fontStyle: 'bold', fontSize: 7.2, ...(rest.headStyles || {}) },
      didParseCell: (data) => {
        if (data.section === 'body') {
          data.cell.styles.lineWidth = { bottom: 0.2, top: 0, left: 0, right: 0 };
          data.cell.styles.lineColor = PDF_LINE;
          if (totalRow && data.row.index === (data.table.body.length - 1)) {
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.textColor = PDF_INK;
            data.cell.styles.fillColor = PDF_ACCENT_SOFT;
          }
        }
        userParse?.(data);
      },
    },
    gapAfter
  );
}

function drawSubjectTable(k: PdfKit, subjects: PdfSubjectStat[], total: number) {
  sectionHead(k, 'Ders Dağılımı', `${subjects.length} ders`, Math.min(subjects.length, 8) * 6 + 7);
  const maxShare = Math.max(1, ...subjects.map((s) => s.count));
  cleanTable(k, {
    head: [['Ders', 'Soru', 'Pay', 'Doğru / Yanlış', 'Doğruluk', 'Çalışılan Konular'].map(k.t)],
    body: subjects.map((s) =>
      [
        s.subject,
        String(s.count),
        total > 0 ? `%${Math.round((s.count / total) * 100)}` : '–',
        dyText(s.sonuc),
        s.sonuc.sonuclu > 0 ? accuracyOf(s.sonuc.dogru, s.sonuc.yanlis) : '–',
        topicsText(s.topics),
      ].map(k.t)
    ),
    columnStyles: {
      0: { cellWidth: 34, fontStyle: 'bold', textColor: PDF_INK },
      1: { cellWidth: 13, halign: 'right', fontStyle: 'bold', textColor: PDF_INK },
      2: { cellWidth: 34 },
      3: { cellWidth: 26, halign: 'center' },
      4: { cellWidth: 16, halign: 'center' },
      5: { cellWidth: 'auto', textColor: PDF_MUTED },
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 2) return;
      const s = subjects[data.row.index];
      if (!s) return;
      const bx = data.cell.x + 11;
      const bw = data.cell.width - 13;
      const by = data.cell.y + data.cell.height / 2 - 1;
      k.doc.setFillColor(...PDF_SOFT);
      k.doc.roundedRect(bx, by, bw, 2, 0.8, 0.8, 'F');
      k.doc.setFillColor(...PDF_ACCENT);
      k.doc.roundedRect(bx, by, Math.max(0.8, (s.count / maxShare) * bw), 2, 0.8, 0.8, 'F');
    },
  });
}

function drawStudentNotes(k: PdfKit, notes: { date: string; text: string }[], max: number) {
  if (!notes.length) return;
  sectionHead(k, 'Öğrenci Notları', `${notes.length} not`, 10);
  const shown = notes.slice(0, max);
  cleanTable(
    k,
    {
      body: shown.map((n) => {
        const lbl = targetDayLabel(n.date);
        return [`${lbl.weekday} ${lbl.label}`, truncate(n.text, 300)].map(k.t);
      }),
      columnStyles: { 0: { cellWidth: 24, fontStyle: 'bold', textColor: PDF_INK }, 1: { cellWidth: 'auto' } },
    },
    notes.length > max ? 1.5 : 5
  );
  if (notes.length > max) paragraph(k, `${notes.length - max} not daha var; uygulamadan görüntülenebilir.`, { size: 7.2, color: PDF_MUTED, gap: 3 });
}

const STATUS_COLOR: Record<TargetDayStatus, RGB> = {
  met: PDF_OK,
  partial: PDF_WARN,
  none: PDF_BAD,
  today: PDF_MUTED,
  future: PDF_MUTED,
};
const STATUS_FILL: Record<TargetDayStatus, RGB> = {
  met: [223, 245, 236],
  partial: [253, 241, 220],
  none: [253, 232, 238],
  today: [243, 245, 249],
  future: [243, 245, 249],
};

function subjectTargetsText(st: WeeklyQuestionTarget['subjectTargets']): string {
  if (!st) return '';
  const pairs: [string, number][] = Array.isArray(st)
    ? st.map((x) => [x.subject, Number(x.target) || 0] as [string, number])
    : Object.entries(st).map(([s, v]) => [s, Number(v) || 0] as [string, number]);
  return pairs
    .filter(([s, v]) => s && v > 0)
    .map(([s, v]) => `${s} ${v}`)
    .join(', ');
}

// Bir hedef: başlık + dört bilgi + gün kutuları (renk = durum)
function drawTargetsSection(k: PdfKit, targets: WeeklyQuestionTarget[], studentId: string, logs: StudentQuestionLog[], emptyText: string) {
  sectionHead(k, 'Soru Hedefleri', targets.length ? `${targets.length} hedef` : '', targets.length ? 42 : 8);
  if (!targets.length) {
    paragraph(k, emptyText, { size: 8.5, color: PDF_MUTED, gap: 4 });
    return;
  }
  targets.forEach((tg) => {
    const res = computeTargetDays(tg, studentId, logs);
    const subjectLabel = tg.subject || 'Tüm Dersler';
    const teacher = tg.assignedByTeacherName || tg.assignedBy || 'Belirtilmemiş';
    const isClass = tg.targetType === 'class';
    const kind = isClass ? `Sınıf Hedefi${tg.className ? ` · ${tg.className}` : ''}` : 'Öğrenciye Özel';
    const result = res.elapsedDays ? `${res.metDays} / ${res.elapsedDays} gün tuttu` : 'Henüz geçen gün yok';
    const rows = res.rows;
    const perLine = 7;
    const lines = Math.max(1, Math.ceil(rows.length / perLine));
    const st = subjectTargetsText(tg.subjectTargets);
    const note = String(tg.notes || '').replace(/\s+/g, ' ').trim();
    const extra = (st ? 5 : 0) + (note ? 5 : 0);
    const boxH = 24 + lines * 12.5 + extra;
    ensureSpace(k, boxH + 3);
    const x0 = k.M;
    const y0 = k.y;
    k.doc.setDrawColor(...PDF_LINE);
    k.doc.setLineWidth(0.3);
    k.doc.setFillColor(255, 255, 255);
    k.doc.roundedRect(x0, y0, k.W, boxH, 2.2, 2.2, 'FD');

    pdfFont(k, 'bold', 9.5, PDF_INK);
    k.doc.text(k.t(subjectLabel), x0 + 4, y0 + 6.5);
    const tw = k.doc.getTextWidth(k.t(subjectLabel));
    pdfFont(k, 'normal', 7.5, PDF_MUTED);
    k.doc.text(k.t(kind), x0 + 4 + tw + 3, y0 + 6.5);
    pdfFont(k, 'bold', 8.5, res.elapsedDays && res.metDays === res.elapsedDays ? PDF_OK : PDF_INK);
    k.doc.text(k.t(result), x0 + k.W - 4, y0 + 6.5, { align: 'right' });

    const facts: [string, string][] = [
      ['Veren', teacher],
      ['Tarih', `${formatTurkishRange(res.start, res.end)} · ${rows.length} gün`],
      ['Günlük Hedef', res.flexible ? `Güne göre · ort. ${res.daily}` : `${res.daily} soru`],
      ['Çözülen', `${res.solved} / ${res.total} soru · %${res.percent}`],
    ];
    const fw = (k.W - 8) / facts.length;
    facts.forEach(([l, v], i) => {
      const fx = x0 + 4 + i * fw;
      pdfFont(k, 'normal', 6.8, PDF_MUTED);
      k.doc.text(k.t(l), fx, y0 + 12.5);
      pdfFont(k, 'bold', 8, PDF_INK);
      k.doc.text((k.doc.splitTextToSize(k.t(v), fw - 3) as string[])[0] || '', fx, y0 + 16.8);
    });

    let yy = y0 + 20;
    const cw = (k.W - 8 - (perLine - 1) * 1.6) / perLine;
    rows.forEach((r, i) => {
      const col = i % perLine;
      const line = Math.floor(i / perLine);
      const cx = x0 + 4 + col * (cw + 1.6);
      const cy = yy + line * 12.5;
      k.doc.setFillColor(...STATUS_FILL[r.status]);
      k.doc.roundedRect(cx, cy, cw, 10.8, 1.4, 1.4, 'F');
      pdfFont(k, 'normal', 6.6, PDF_MUTED);
      k.doc.text(k.t(`${r.weekday} ${r.label}`), cx + 2, cy + 3.6);
      pdfFont(k, 'bold', 8.2, STATUS_COLOR[r.status]);
      k.doc.text(k.t(r.status === 'future' ? '–' : `${r.solved} / ${r.target}`), cx + 2, cy + 8.4);
    });
    yy += lines * 12.5;
    if (st) {
      pdfFont(k, 'normal', 7.3, PDF_TEXT);
      k.doc.text((k.doc.splitTextToSize(k.t(`Ders hedefleri: ${st}`), k.W - 8) as string[])[0] || '', x0 + 4, yy + 2.5);
      yy += 5;
    }
    if (note) {
      pdfFont(k, 'normal', 7.3, PDF_TEXT);
      k.doc.text((k.doc.splitTextToSize(k.t(`Öğretmen notu: ${note}`), k.W - 8) as string[])[0] || '', x0 + 4, yy + 2.5);
    }
    k.y = y0 + boxH + 4;
  });
}

function drawSignatures(k: PdfKit) {
  ensureSpace(k, 24);
  k.y += 4;
  const gap = 14;
  const colW = (k.W - gap) / 2;
  ['Öğretmen', 'Veli'].forEach((title, i) => {
    const x = k.M + i * (colW + gap);
    pdfFont(k, 'bold', 8.5, PDF_INK);
    k.doc.text(k.t(title), x, k.y + 4);
    k.doc.setDrawColor(...PDF_LINE);
    k.doc.setLineWidth(0.3);
    k.doc.line(x, k.y + 15, x + colW, k.y + 15);
    pdfFont(k, 'normal', 6.8, PDF_MUTED);
    k.doc.text(k.t('Ad Soyad · İmza · Tarih'), x, k.y + 18.5);
  });
  k.y += 21;
}

// Bütün sayfalara üst bilgi (2. sayfadan itibaren) ve alt bilgi
function drawPageFrames(k: PdfKit, runningHeader: string, footerLeft: string, reportDate: string) {
  const { doc } = k;
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFillColor(...PDF_ACCENT);
      doc.rect(0, 0, k.pageW, 1.2, 'F');
      pdfFont(k, 'normal', 7.2, PDF_MUTED);
      doc.text((doc.splitTextToSize(k.t(runningHeader), k.W) as string[])[0] || '', k.M, 9);
      doc.setDrawColor(...PDF_LINE);
      doc.setLineWidth(0.2);
      doc.line(k.M, 11.5, k.pageW - k.M, 11.5);
    }
    doc.setDrawColor(...PDF_LINE);
    doc.setLineWidth(0.2);
    doc.line(k.M, k.pageH - 11, k.pageW - k.M, k.pageH - 11);
    pdfFont(k, 'normal', 7, PDF_MUTED);
    doc.text((doc.splitTextToSize(k.t(footerLeft), k.W - 62) as string[])[0] || '', k.M, k.pageH - 7);
    doc.text(k.t(`${reportDate} · Sayfa ${i} / ${n}`), k.pageW - k.M, k.pageH - 7, { align: 'right' });
  }
}

// ---------------------------------------------------------------------------
// Grafik (tuval → PNG)
// ---------------------------------------------------------------------------
const CHART_W = 1600;
const CHART_H = 520;
const CHART_RATIO = CHART_H / CHART_W;
const CHART_ACCENT = '#1f2a44'; // Aşama 638: lacivert (eski indigo)
const CHART_ACCENT_SOFT = '#cbd5e8';
const CHART_TARGET = '#b25109';
const chartFont = (weight: string, px: number) => `${weight} ${px}px Arial, "Liberation Sans", "Helvetica Neue", "Segoe UI", sans-serif`;

function niceAxis(maxVal: number) {
  const raw = Math.max(1, maxVal) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) || 10) * mag;
  return { step, maxY: step * Math.ceil(maxVal / step) };
}

interface ChartBar {
  value: number;
  label: string;
  sub: string;
  /** Hedef altında kalan geçmiş gün: açık renk sütun */
  soft?: boolean;
}

function drawBarChart(bars: ChartBar[], opts: { legend: string; target?: (number | null)[]; targetLegend?: string }): string {
  const canvas = document.createElement('canvas');
  canvas.width = CHART_W;
  canvas.height = CHART_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CHART_W, CHART_H);

  const left = 78;
  const right = CHART_W - 12;
  const top = 70;
  const bottom = CHART_H - 84;
  const plotH = bottom - top;
  const targets = opts.target || [];
  const hasTarget = targets.some((v) => v !== null && v !== undefined && v > 0);
  const maxVal = Math.max(10, ...bars.map((b) => b.value), ...targets.map((v) => v || 0)) * 1.12;
  const { step, maxY } = niceAxis(maxVal);
  const yOf = (v: number) => bottom - (v / maxY) * plotH;

  // Lejant (sağ üst)
  ctx.textBaseline = 'middle';
  ctx.font = chartFont('500', 23);
  const items: { draw: (x: number) => void; text: string }[] = [
    {
      text: opts.legend,
      draw: (x) => {
        ctx.fillStyle = CHART_ACCENT;
        ctx.beginPath();
        ctx.roundRect(x, 24, 22, 22, 5);
        ctx.fill();
      },
    },
  ];
  if (hasTarget)
    items.push({
      text: opts.targetLegend || 'Günlük hedef',
      draw: (x) => {
        ctx.strokeStyle = CHART_TARGET;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, 35);
        ctx.lineTo(x + 26, 35);
        ctx.stroke();
      },
    });
  let lx = right;
  ctx.textAlign = 'left';
  for (let i = items.length - 1; i >= 0; i--) {
    const w = ctx.measureText(items[i].text).width;
    lx -= w + 36;
    items[i].draw(lx);
    ctx.fillStyle = '#334155';
    ctx.fillText(items[i].text, lx + 34, 35);
    lx -= 34;
  }

  // Izgara
  ctx.textAlign = 'right';
  ctx.font = chartFont('400', 21);
  for (let v = 0; v <= maxY + 0.001; v += step) {
    const y = yOf(v);
    ctx.strokeStyle = v === 0 ? '#cdd5e2' : '#eef1f6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillStyle = '#667184';
    ctx.fillText(String(Math.round(v * 10) / 10), left - 14, y);
  }

  const slot = (right - left) / Math.max(1, bars.length);
  const barW = Math.min(slot * 0.5, 120);
  bars.forEach((b, i) => {
    const cx = left + slot * i + slot / 2;
    const x = cx - barW / 2;
    if (b.value > 0) {
      const y = yOf(b.value);
      const h = Math.max(bottom - y, 4);
      ctx.fillStyle = b.soft ? CHART_ACCENT_SOFT : CHART_ACCENT;
      ctx.beginPath();
      ctx.roundRect(x, bottom - h, barW, h, [10, 10, 0, 0]);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = chartFont('700', 24);
    ctx.fillStyle = b.value > 0 ? '#0f172a' : '#94a0b4';
    ctx.fillText(String(b.value), cx, yOf(b.value) - 12);
    ctx.font = chartFont('700', 22);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(b.label, cx, bottom + 34);
    ctx.font = chartFont('400', 20);
    ctx.fillStyle = '#667184';
    ctx.fillText(b.sub, cx, bottom + 62);
  });

  // Günün hedefi: sütun üstünde kısa çizgi
  if (hasTarget) {
    ctx.strokeStyle = CHART_TARGET;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    targets.forEach((v, i) => {
      if (!v || v <= 0) return;
      const y = yOf(v);
      const cx = left + slot * i + slot / 2;
      ctx.beginPath();
      ctx.moveTo(cx - barW / 2 - 14, y);
      ctx.lineTo(cx + barW / 2 + 14, y);
      ctx.stroke();
    });
  }
  return canvas.toDataURL('image/png');
}

function drawChartImage(k: PdfKit, img: string, ratio: number) {
  if (!img) return;
  const h = k.W * ratio;
  ensureSpace(k, h + 2);
  try {
    k.doc.addImage(img, 'PNG', k.M, k.y, k.W, h, undefined, 'FAST');
    k.y += h + 3;
  } catch (e) {
    console.warn('[PDF] Grafik eklenemedi:', e);
  }
}

/**
 * Haftalık grafik (PDF için). dailyTargets: her günün hedefi (gunHedefi; yoksa null).
 */
export function generateWeeklyChartCanvas(analytics: WeeklyAnalytics, dailyTargets?: (number | null)[]): string {
  const today = formatDateISO(new Date());
  const bars: ChartBar[] = analytics.days.map((d, i) => {
    const goal = dailyTargets?.[i] || 0;
    return {
      value: d.totalQuestions,
      label: d.dayShortName,
      sub: targetDayLabel(d.dateStr).label,
      soft: goal > 0 && d.dateStr < today && d.totalQuestions < goal,
    };
  });
  const vals = (dailyTargets || []).filter((v): v is number => !!v && v > 0);
  const same = vals.length > 0 && vals.every((v) => v === vals[0]);
  return drawBarChart(bars, {
    legend: 'Çözülen Soru',
    target: dailyTargets,
    targetLegend: same ? `Günlük Hedef ${vals[0]}` : 'Günün Hedefi',
  });
}

/**
 * Aylık grafik (PDF için): ayın haftalarına göre çözülen soru.
 */
export function generateMonthlyChartCanvas(analytics: MonthlyAnalytics): string {
  const bars: ChartBar[] = analytics.weeks.map((w) => {
    const a = parseYmdLocal(w.startDateStr);
    const b = parseYmdLocal(w.endDateStr);
    return {
      value: w.totalQuestions,
      label: `${w.weekIndex}. Hafta`,
      sub: a && b ? `${a.d}–${b.d} ${TURKISH_MONTHS[b.m]}` : '',
    };
  });
  return drawBarChart(bars, { legend: 'Çözülen Soru' });
}

export interface PdfTargetOptions {
  logs?: StudentQuestionLog[];
  // Rapor tarih aralığına denk gelen hedefleri döndürür (YYYY-MM-DD, YYYY-MM-DD)
  getTargets?: (rangeStart: string, rangeEnd: string) => WeeklyQuestionTarget[];
}

function safeTargets(options: PdfTargetOptions | undefined, start: string, end: string): WeeklyQuestionTarget[] {
  try {
    return options?.getTargets ? options.getTargets(start, end) || [] : [];
  } catch (e) {
    console.warn('[PDF] Hedefler alınamadı:', e);
    return [];
  }
}

// Günün hedef durumu (ekranlardaki gunHedefi ile aynı kural)
interface GunDurum {
  goal: number;
  text: string;
  color: RGB;
  bold?: boolean;
  met: boolean;
  counted: boolean; // geçmiş gün ve hedefi var
}
function gunDurumu(ymd: string, solved: number, today: string, rows: Array<{ t: WeeklyQuestionTarget; res: TargetDaysResult }>): GunDurum {
  const g = gunHedefi(ymd, rows);
  if (ymd > today) return { goal: g.goal, text: g.goal > 0 ? 'Henüz gelmedi' : '–', color: PDF_MUTED, met: false, counted: false };
  if (g.goal <= 0) return { goal: 0, text: solved > 0 ? 'Hedef yok' : 'Kayıt yok', color: solved > 0 ? PDF_MUTED : PDF_BAD, met: false, counted: false };
  if (g.tamam) return { goal: g.goal, text: 'Hedef tamam', color: PDF_OK, bold: true, met: true, counted: true };
  if (ymd === today) return { goal: g.goal, text: `Bugün · ${g.goal - g.sayilan} kaldı`, color: PDF_MUTED, met: false, counted: false };
  if (solved <= 0) return { goal: g.goal, text: 'Soru girilmedi', color: PDF_BAD, met: false, counted: true };
  return { goal: g.goal, text: `${g.goal - g.sayilan} soru eksik`, color: PDF_WARN, met: false, counted: true };
}

const ozetSonuc = (a: { totalCorrect: number; totalWrong: number; totalEmpty: number; totalScored: number; totalQuestions: number }): SoruSonucu => ({
  soru: a.totalQuestions,
  sonuclu: a.totalScored,
  dogru: a.totalCorrect,
  yanlis: a.totalWrong,
  bos: a.totalEmpty,
  sonucsuz: Math.max(0, a.totalQuestions - a.totalScored),
});

const studentMeta = (className: string, student?: Student | null) =>
  [className && className !== '–' ? className : '', student?.studentNumber ? `No ${student.studentNumber}` : ''].filter(Boolean).join(' · ') || '–';

/**
 * Haftalık soru çözüm raporu (PDF). Normal bir hafta 1-2 sayfadır.
 */
export function downloadWeeklyPDF(analytics: WeeklyAnalytics, student?: Student | null, options?: PdfTargetOptions): Promise<void> {
  return loadPdfLibs()
    .then(() => buildWeeklyPDF(analytics, student, options))
    .catch(reportPdfError);
}
function buildWeeklyPDF(analytics: WeeklyAnalytics, student?: Student | null, options?: PdfTargetOptions): void {
  const k = createPdfKit();
  const { date: reportDate, dateTime } = nowTr();
  const today = formatDateISO(new Date());
  const logs = options?.logs || [];
  const studentId = analytics.studentId;
  const className = analytics.className || student?.className || '–';
  const period = formatTurkishRange(analytics.startDateStr, analytics.endDateStr);
  const targets = safeTargets(options, analytics.startDateStr, analytics.endDateStr);
  const details = collectPeriodDetails(options?.logs, studentId, analytics.startDateStr, analytics.endDateStr);
  const hasData = analytics.totalQuestions > 0;
  const tRows = targets.map((t) => ({ t, res: computeTargetDays(t, studentId, logs, today) }));
  const durum = analytics.days.map((d) => gunDurumu(d.dateStr, d.totalQuestions, today, tRows));
  const hedefGun = durum.filter((x) => x.counted);
  const tutulan = hedefGun.filter((x) => x.met).length;
  const hasGoal = durum.some((x) => x.goal > 0);
  const sonuc = ozetSonuc(analytics);

  drawCover(k, { kind: 'Haftalık Soru Çözüm Raporu', name: analytics.studentName, meta: studentMeta(className, student), period, generatedAt: dateTime });

  const prevText =
    analytics.previousWeekTotal > 0
      ? `Önceki haftaya göre ${analytics.weeklyDifference >= 0 ? '+' : ''}${analytics.weeklyDifference} soru (önceki hafta ${analytics.previousWeekTotal}).`
      : 'Önceki haftada soru kaydı yok; karşılaştırma yapılamadı.';

  if (!hasData) {
    drawKpiCards(k, [
      { label: 'Çözülen Soru', value: '0', sub: 'Bu hafta kayıt yok' },
      { label: 'Çalışılan Gün', value: `0 / 7`, sub: 'Soru girilmedi' },
      { label: 'Hedefe Uyum', value: hasGoal ? `0 / ${hedefGun.length}` : '–', sub: hasGoal ? 'gün hedef tuttu' : 'Hedef verilmedi' },
      { label: 'Doğruluk', value: '–', sub: 'Doğru / yanlış yok' },
    ]);
    sectionHead(k, 'Özet', '', 8);
    bulletList(k, [`${period} tarihleri arasında soru çözümü girilmedi.`, prevText]);
  } else {
    const missing = analytics.days.filter((d) => !d.hasSolved && d.dateStr <= today).map((d) => d.dayShortName);
    drawKpiCards(k, [
      { label: 'Çözülen Soru', value: String(analytics.totalQuestions), sub: `Günde ortalama ${fmtNum(analytics.dailyAverage)}` },
      {
        label: 'Çalışılan Gün',
        value: `${analytics.solvedDaysCount} / 7`,
        sub: missing.length ? `Girilmeyen: ${missing.join(', ')}` : 'Her gün soru çözüldü',
      },
      {
        label: 'Hedefe Uyum',
        value: hedefGun.length ? `${tutulan} / ${hedefGun.length}` : '–',
        sub: hedefGun.length ? 'gün hedef tuttu' : hasGoal ? 'Henüz geçen gün yok' : 'Hedef verilmedi',
        tone: hedefGun.length && tutulan === hedefGun.length ? PDF_OK : undefined,
      },
      {
        label: 'Doğruluk',
        value: sonuc.sonuclu > 0 ? accuracyOf(sonuc.dogru, sonuc.yanlis) : '–',
        sub: sonuc.sonuclu > 0 ? `${sonuc.sonuclu} soruda D/Y girildi` : 'Doğru / yanlış girilmedi',
      },
    ]);
    drawResultBar(k, sonuc);

    // Grafik
    sectionHead(k, 'Günlük Soru Sayısı', '', 50);
    drawChartImage(k, generateWeeklyChartCanvas(analytics, durum.map((x) => (x.goal > 0 ? x.goal : null))), CHART_RATIO);

    // Özet
    sectionHead(k, 'Özet', '', 14);
    const solvedDays = analytics.days.filter((d) => d.totalQuestions > 0);
    const best = [...solvedDays].sort((a, b) => b.totalQuestions - a.totalQuestions)[0];
    const least = [...solvedDays].sort((a, b) => a.totalQuestions - b.totalQuestions)[0];
    const top = analytics.subjectBreakdown[0];
    const bullets: string[] = [
      `${analytics.solvedDaysCount} gün çalışılarak toplam ${analytics.totalQuestions} soru çözüldü (günde ortalama ${fmtNum(analytics.dailyAverage)}).`,
    ];
    if (best && least && best !== least) bullets.push(`En çok soru ${best.dayName} (${best.totalQuestions}), en az ${least.dayName} (${least.totalQuestions}) günü çözüldü.`);
    if (top)
      bullets.push(
        analytics.subjectBreakdown.length === 1
          ? `Yalnız ${top.subject} çalışıldı.`
          : `En çok ${top.subject} çalışıldı (soruların %${top.percentage}'i); toplam ${analytics.subjectBreakdown.length} ders.`
      );
    if (hedefGun.length) bullets.push(`Hedef verilen ve geçen ${hedefGun.length} günün ${tutulan} gününde hedef tutuldu.`);
    bullets.push(
      sonuc.sonuclu > 0
        ? `Doğru / yanlış ${sonuc.soru} sorunun ${sonuc.sonuclu} tanesinde girildi: ${sonuc.dogru} doğru, ${sonuc.yanlis} yanlış${sonuc.bos ? `, ${sonuc.bos} boş` : ''} (doğruluk ${accuracyOf(sonuc.dogru, sonuc.yanlis)}).` +
            (sonuc.sonucsuz > 0 ? ` Kalan ${sonuc.sonucsuz} soruda yalnız soru sayısı girildi.` : '')
        : 'Bu hafta doğru / yanlış girilmedi; yalnız soru sayıları kaydedildi.'
    );
    bullets.push(prevText);
    bulletList(k, bullets);

    // Günlük döküm
    sectionHead(k, 'Günlük Döküm', '', 30);
    const totalGoal = durum.reduce((a, x) => a + (x.goal > 0 ? x.goal : 0), 0);
    const body = analytics.days.map((d, i) =>
      [
        `${d.dayShortName} ${targetDayLabel(d.dateStr).label}`,
        String(d.totalQuestions),
        durum[i].goal > 0 ? String(durum[i].goal) : '–',
        durum[i].text,
        dyText({ sonuclu: d.totalScored, dogru: d.totalCorrect, yanlis: d.totalWrong, bos: d.totalEmpty }),
        d.subjects.length ? d.subjects.map((s) => `${s.subject} ${s.count}`).join(', ') : '–',
      ].map(k.t)
    );
    body.push(
      [
        'Toplam',
        String(analytics.totalQuestions),
        totalGoal > 0 ? String(totalGoal) : '–',
        hedefGun.length ? `${tutulan} / ${hedefGun.length} gün` : '',
        dyText(sonuc),
        `${analytics.subjectBreakdown.length} ders`,
      ].map(k.t)
    );
    cleanTable(k, {
      totalRow: true,
      head: [['Gün', 'Soru', 'Hedef', 'Durum', 'Doğru / Yanlış', 'Dersler'].map(k.t)],
      body,
      columnStyles: {
        0: { cellWidth: 22, fontStyle: 'bold', textColor: PDF_INK },
        1: { cellWidth: 13, halign: 'right', fontStyle: 'bold', textColor: PDF_INK },
        2: { cellWidth: 13, halign: 'right' },
        3: { cellWidth: 30 },
        4: { cellWidth: 26, halign: 'center' },
        5: { cellWidth: 'auto', textColor: PDF_MUTED },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 3 && data.row.index < durum.length) {
          const s = durum[data.row.index];
          data.cell.styles.textColor = s.color;
          if (s.bold) data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    const subjects: PdfSubjectStat[] =
      details?.subjects ??
      analytics.subjectBreakdown.map((s) => {
        const r = bosSonuc();
        analytics.days.forEach((d) => d.subjects.forEach((x) => x.subject === s.subject && sonucTopla(r, girdiSonucu({ questionCount: x.count, correctCount: x.correct, wrongCount: x.wrong }))));
        return { subject: s.subject, count: s.count, sonuc: r, topics: [] };
      });
    if (subjects.length) drawSubjectTable(k, subjects, analytics.totalQuestions);
  }

  if (details) drawStudentNotes(k, details.notes, 10);
  drawTargetsSection(k, targets, studentId, logs, 'Bu hafta için öğretmen hedefi yok.');
  drawSignatures(k);
  drawPageFrames(k, `Haftalık Soru Çözüm Raporu · ${analytics.studentName} · ${period}`, `${analytics.studentName} · ${period}`, reportDate);

  k.doc.save(`${analytics.studentName.replace(/\s+/g, '_')}_Haftalik_Soru_Raporu.pdf`);
}

/**
 * Aylık soru çözüm raporu (PDF).
 */
export function downloadMonthlyPDF(analytics: MonthlyAnalytics, student?: Student | null, options?: PdfTargetOptions): Promise<void> {
  return loadPdfLibs()
    .then(() => buildMonthlyPDF(analytics, student, options))
    .catch(reportPdfError);
}
function buildMonthlyPDF(analytics: MonthlyAnalytics, student?: Student | null, options?: PdfTargetOptions): void {
  const k = createPdfKit();
  const { date: reportDate, dateTime } = nowTr();
  const today = formatDateISO(new Date());
  const logs = options?.logs || [];
  const studentId = analytics.studentId;
  const className = analytics.className || student?.className || '–';
  const daysInMonth = new Date(analytics.year, analytics.month + 1, 0).getDate();
  const mm = String(analytics.month + 1).padStart(2, '0');
  const monthStart = `${analytics.year}-${mm}-01`;
  const monthEnd = `${analytics.year}-${mm}-${String(daysInMonth).padStart(2, '0')}`;
  const targets = safeTargets(options, monthStart, monthEnd);
  const details = collectPeriodDetails(options?.logs, studentId, monthStart, monthEnd);
  const hasData = analytics.totalQuestions > 0;
  const prevMonthDate = new Date(analytics.year, analytics.month - 1, 1);
  const prevMonthLabel = `${TURKISH_MONTHS[prevMonthDate.getMonth()]} ${prevMonthDate.getFullYear()}`;
  const sonuc = ozetSonuc(analytics);

  // Ayın günleri için hedef durumu (gunHedefi)
  const tRows = targets.map((t) => ({ t, res: computeTargetDays(t, studentId, logs, today) }));
  const perDay = new Map<string, number>();
  for (const l of logs) if (l.studentId === studentId && l.date >= monthStart && l.date <= monthEnd) perDay.set(l.date, (perDay.get(l.date) || 0) + (Number(l.totalQuestions) || 0));
  const gunler: GunDurum[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${analytics.year}-${mm}-${String(d).padStart(2, '0')}`;
    gunler.push(gunDurumu(ymd, perDay.get(ymd) || 0, today, tRows));
  }
  const hedefGun = gunler.filter((x) => x.counted);
  const tutulan = hedefGun.filter((x) => x.met).length;

  drawCover(k, {
    kind: 'Aylık Soru Çözüm Raporu',
    name: analytics.studentName,
    meta: studentMeta(className, student),
    period: `${analytics.monthLabel}`,
    generatedAt: dateTime,
  });

  const prevText =
    analytics.previousMonthTotal > 0
      ? `Önceki aya (${prevMonthLabel}) göre ${analytics.monthlyDifference >= 0 ? '+' : ''}${analytics.monthlyDifference} soru (önceki ay ${analytics.previousMonthTotal}).`
      : `Önceki ayda (${prevMonthLabel}) soru kaydı yok; karşılaştırma yapılamadı.`;

  if (!hasData) {
    drawKpiCards(k, [
      { label: 'Çözülen Soru', value: '0', sub: 'Bu ay kayıt yok' },
      { label: 'Çalışılan Gün', value: `0 / ${daysInMonth}`, sub: 'Soru girilmedi' },
      { label: 'Hedefe Uyum', value: hedefGun.length ? `0 / ${hedefGun.length}` : '–', sub: hedefGun.length ? 'gün hedef tuttu' : 'Hedef verilmedi' },
      { label: 'Doğruluk', value: '–', sub: 'Doğru / yanlış yok' },
    ]);
    sectionHead(k, 'Özet', '', 8);
    bulletList(k, [`${analytics.monthLabel} ayında soru çözümü girilmedi.`, prevText]);
  } else {
    drawKpiCards(k, [
      { label: 'Çözülen Soru', value: String(analytics.totalQuestions), sub: `Haftada ortalama ${fmtNum(analytics.weeklyAverage)}` },
      { label: 'Çalışılan Gün', value: `${analytics.activeDaysCount} / ${daysInMonth}`, sub: 'gün soru çözüldü' },
      {
        label: 'Hedefe Uyum',
        value: hedefGun.length ? `${tutulan} / ${hedefGun.length}` : '–',
        sub: hedefGun.length ? 'gün hedef tuttu' : 'Hedef verilmedi',
        tone: hedefGun.length && tutulan === hedefGun.length ? PDF_OK : undefined,
      },
      {
        label: 'Doğruluk',
        value: sonuc.sonuclu > 0 ? accuracyOf(sonuc.dogru, sonuc.yanlis) : '–',
        sub: sonuc.sonuclu > 0 ? `${sonuc.sonuclu} soruda D/Y girildi` : 'Doğru / yanlış girilmedi',
      },
    ]);
    drawResultBar(k, sonuc);

    sectionHead(k, 'Haftalara Göre Soru Sayısı', '', 50);
    drawChartImage(k, generateMonthlyChartCanvas(analytics), CHART_RATIO);

    sectionHead(k, 'Özet', '', 14);
    const topWeek = [...analytics.weeks].sort((a, b) => b.totalQuestions - a.totalQuestions)[0];
    const top = analytics.subjectBreakdown[0];
    const bullets: string[] = [`Ayın ${daysInMonth} gününün ${analytics.activeDaysCount} gününde toplam ${analytics.totalQuestions} soru çözüldü.`];
    if (topWeek && topWeek.totalQuestions > 0) bullets.push(`En çok soru ${topWeek.weekIndex}. haftada çözüldü (${topWeek.totalQuestions}).`);
    if (top)
      bullets.push(
        analytics.subjectBreakdown.length === 1
          ? `Yalnız ${top.subject} çalışıldı.`
          : `En çok ${top.subject} çalışıldı (soruların %${top.percentage}'i); toplam ${analytics.subjectBreakdown.length} ders.`
      );
    if (hedefGun.length) bullets.push(`Hedef verilen ve geçen ${hedefGun.length} günün ${tutulan} gününde hedef tutuldu.`);
    bullets.push(
      sonuc.sonuclu > 0
        ? `Doğru / yanlış ${sonuc.soru} sorunun ${sonuc.sonuclu} tanesinde girildi: ${sonuc.dogru} doğru, ${sonuc.yanlis} yanlış${sonuc.bos ? `, ${sonuc.bos} boş` : ''} (doğruluk ${accuracyOf(sonuc.dogru, sonuc.yanlis)}).` +
            (sonuc.sonucsuz > 0 ? ` Kalan ${sonuc.sonucsuz} soruda yalnız soru sayısı girildi.` : '')
        : 'Bu ay doğru / yanlış girilmedi; yalnız soru sayıları kaydedildi.'
    );
    bullets.push(prevText);
    bulletList(k, bullets);

    sectionHead(k, 'Haftalık Döküm', '', 26);
    const body = analytics.weeks.map((w) =>
      [
        `${w.weekIndex}. Hafta`,
        formatTurkishRange(w.startDateStr, w.endDateStr),
        String(w.totalQuestions),
        `${w.activeDaysCount} gün`,
        dyText({ sonuclu: w.totalScored, dogru: w.totalCorrect, yanlis: w.totalWrong, bos: w.totalEmpty }),
        w.totalQuestions > 0 ? w.topSubject || '–' : '–',
      ].map(k.t)
    );
    body.push(['Toplam', analytics.monthLabel, String(analytics.totalQuestions), `${analytics.activeDaysCount} gün`, dyText(sonuc), `${analytics.subjectBreakdown.length} ders`].map(k.t));
    cleanTable(k, {
      totalRow: true,
      head: [['Hafta', 'Tarih', 'Soru', 'Çalışılan', 'Doğru / Yanlış', 'En Çok Çalışılan Ders'].map(k.t)],
      body,
      columnStyles: {
        0: { cellWidth: 20, fontStyle: 'bold', textColor: PDF_INK },
        1: { cellWidth: 38 },
        2: { cellWidth: 14, halign: 'right', fontStyle: 'bold', textColor: PDF_INK },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 28, halign: 'center' },
        5: { cellWidth: 'auto', textColor: PDF_MUTED },
      },
    });

    const subjects: PdfSubjectStat[] =
      details?.subjects ?? analytics.subjectBreakdown.map((s) => ({ subject: s.subject, count: s.count, sonuc: bosSonuc(), topics: [] }));
    if (subjects.length) drawSubjectTable(k, subjects, analytics.totalQuestions);
  }

  if (details) drawStudentNotes(k, details.notes, 15);
  drawTargetsSection(k, targets, studentId, logs, 'Bu ay için öğretmen hedefi yok.');
  drawSignatures(k);
  drawPageFrames(k, `Aylık Soru Çözüm Raporu · ${analytics.studentName} · ${analytics.monthLabel}`, `${analytics.studentName} · ${analytics.monthLabel}`, reportDate);

  k.doc.save(`${analytics.studentName.replace(/\s+/g, '_')}_Aylik_Soru_Raporu.pdf`);
}
