// ============================================================================
// Aşama 432: Haftam — planın konusuyla ilgili deneme başarısı (şube ve öğrenci). Saf işlev; sınanır.
//  • Doğru / yanlış KARNELERLE AYNI kuralla (lgs.markOf); seviye KARNELERLE AYNI eşiklerle (analiz.levelOf:
//    %70+ iyi · %50–69 tekrar · %30–49 takviye · %30 altı kritik).
//  • Hangi sorular: önce planın kendi kazanımları (konu denemeye girdiyse), yanında aynı ünitenin daha önceki
//    kazanımları ("bağlı"). Hiçbiri yoksa dersin bütün soruları ("ders") — ekranda kapsam açıkça yazılır.
//  • Kod karşılaştırması rakamlarla (FB.6.2.3 ↔ F.6.2.3.1 ↔ 6.2.3): kazanimBank.digitsKey.
//  • O dersin oturumuna girmeyen öğrenci (cevabı boş) hesaba girmez (karnelerdeki Aşama 289 kuralı).
// ============================================================================
import { markOf, type ExamQuestion } from '../deneme/lgs';
import { levelOf, type Level } from '../deneme/analiz';
import { digitsKey } from '../deneme/kazanimBank';

export interface IlgiSinav {
  id: string;
  name: string;
  examDate: string;
  subjects: Array<{ key: string }>;
  questions: Record<string, ExamQuestion[]>;
}
export interface IlgiCevap {
  examId: string;
  studentId: string;
  studentName: string;
  classId: string | null;
  answers: Record<string, string>;
}
export interface IlgiOgrenci {
  id: string;
  ad: string;
  classId: string;
  d: number;
  total: number;
  rate: number;
  seviye: Level;
}
export interface IlgiSube {
  classId: string;
  ort: number | null;
  dagilim: Record<Level, number>;
  ogrenci: number;
}
export type IlgiKapsam = 'konu' | 'bagli' | 'ders' | 'yok';
export interface IlgiSonuc {
  kapsam: IlgiKapsam;
  sinavlar: Array<{ id: string; name: string; examDate: string }>;
  subeler: Record<string, IlgiSube>;
  ogrenciler: IlgiOgrenci[];
}

const BOS_DAGILIM = (): Record<Level, number> => ({ iyi: 0, tekrar: 0, etut: 0, kritik: 0 });

/** Planın kazanım kodları → soru seçici ve kapsam */
export function soruSecici(planKodlari: string[]): { konu: (kod?: string) => boolean; bagli: (kod?: string) => boolean } {
  const plan = planKodlari.map(digitsKey).filter((k) => k.split('.').length >= 3);
  if (!plan.length) return { konu: () => false, bagli: () => false };
  const unite = plan[0].split('.').slice(0, 2).join('.');
  const enKucuk = Math.min(...plan.filter((p) => p.startsWith(unite + '.')).map((p) => Number(p.split('.')[2])));
  return {
    konu: (kod) => {
      const d = digitsKey(kod || '');
      return !!d && plan.some((p) => d === p || d.startsWith(p + '.'));
    },
    bagli: (kod) => {
      const d = digitsKey(kod || '');
      if (!d.startsWith(unite + '.')) return false;
      const no = Number(d.split('.')[2]);
      return Number.isFinite(no) && no < enKucuk;
    },
  };
}

export function ilgiliBasari(sinavlar: IlgiSinav[], cevaplar: IlgiCevap[], dersKey: string, planKodlari: string[]): IlgiSonuc {
  const ilgili = sinavlar.filter((s) => s.subjects.some((x) => x.key === dersKey));
  const bos: IlgiSonuc = { kapsam: 'yok', sinavlar: [], subeler: {}, ogrenciler: [] };
  if (!ilgili.length) return bos;
  const sec = soruSecici(planKodlari);
  const herSoru = ilgili.flatMap((s) => s.questions[dersKey] || []);
  const kapsam: IlgiKapsam = herSoru.some((q) => q.answer && sec.konu(q.kazanimCode)) ? 'konu' : herSoru.some((q) => q.answer && sec.bagli(q.kazanimCode)) ? 'bagli' : 'ders';
  const secili = (q: ExamQuestion) => !!q.answer && (kapsam === 'ders' || sec.konu(q.kazanimCode) || sec.bagli(q.kazanimCode));

  const sinavMap = new Map(ilgili.map((s) => [s.id, s]));
  const ogr = new Map<string, IlgiOgrenci>();
  for (const c of cevaplar) {
    const s = sinavMap.get(c.examId);
    if (!s || !c.classId) continue;
    const ans = c.answers[dersKey] || '';
    if (!ans.trim()) continue; // oturuma girmedi
    let d = 0;
    let total = 0;
    (s.questions[dersKey] || []).forEach((q, i) => {
      if (!secili(q)) return;
      total++;
      if (markOf(ans[i], q) === 'D') d++;
    });
    if (!total) continue;
    const x = ogr.get(c.studentId) || { id: c.studentId, ad: c.studentName, classId: c.classId, d: 0, total: 0, rate: 0, seviye: 'kritik' as Level };
    x.d += d;
    x.total += total;
    x.classId = c.classId;
    if (c.studentName) x.ad = c.studentName;
    ogr.set(c.studentId, x);
  }
  const ogrenciler = [...ogr.values()].map((x) => {
    const rate = Math.round((x.d / x.total) * 100);
    return { ...x, rate, seviye: levelOf(rate) };
  });
  const subeler: Record<string, IlgiSube> = {};
  const toplam: Record<string, { d: number; t: number }> = {};
  for (const o of ogrenciler) {
    const s = (subeler[o.classId] = subeler[o.classId] || { classId: o.classId, ort: null, dagilim: BOS_DAGILIM(), ogrenci: 0 });
    s.dagilim[o.seviye]++;
    s.ogrenci++;
    const t = (toplam[o.classId] = toplam[o.classId] || { d: 0, t: 0 });
    t.d += o.d;
    t.t += o.total;
  }
  for (const [k, t] of Object.entries(toplam)) subeler[k].ort = t.t ? Math.round((t.d / t.t) * 100) : null;
  return { kapsam, sinavlar: ilgili.map((s) => ({ id: s.id, name: s.name, examDate: s.examDate })), subeler, ogrenciler: ogrenciler.sort((a, b) => a.rate - b.rate) };
}

/** Kapsamın ekrandaki adı */
export const KAPSAM_YAZI: Record<IlgiKapsam, string> = {
  konu: 'bu konunun kazanımları',
  bagli: 'aynı ünitenin önceki kazanımları',
  ders: 'dersin bütün soruları',
  yok: '',
};
