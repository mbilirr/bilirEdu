// ============================================================================
// Aşama 763: KARNELERDE BRANŞ GİZLİLİĞİ (Mustafa 18 Ara)
//   - İdare (kurum yöneticisi, Müdür, Müdür Yrd.), Rehberlik ve Ölçme Değerlendirme: bütün karneler, bütün branşlar.
//   - Zümre Başkanı: zümresinin branşları (ör. Fen zümresi: Fen Bilimleri); başka branş yok.
//   - Öğretmen (ve rolü verilmemiş öğretmen, etüt öğretmeni): girdiği sınıflar (sınıf sınırı zaten getClasses'ta)
//     ve yalnız kendi branşı.
// Kısıtlı kişide bütün dersleri birlikte gösteren karneler (Genel, Tek sayfa, Öncelikli konular, Veli karnesi;
// sınıfta Sınıf karnesi ve Birleştirilmiş karne) kapanır; branşa göre süzülebilen karneler (Kazanım takibi,
// Çalışma planı, Branş karnesi; sınıfta Branş gelişim karnesi) yalnız izinli branşlarla açılır.
// Not: bu ekran / PDF / e-posta / SMS katmanıdır. Aşama 764: aynı kural veritabanında da var (deneme_ders_izni,
// deneme_sonuclari_suzulu): kısıtlı öğretmene başka branşların cevapları ve optik satırı hiç gelmez (denemeService).
// ============================================================================
import { ZUMRELER, normalizeSubject } from '../subjects';

/** Deneme ders anahtarı → ders adları (5-7'de 'sos' Sosyal Bilgiler, 8'de T.C. İnkılap Tarihi) */
const DERS_ADLARI: Record<string, string[]> = {
  tr: ['Türkçe', 'Türk Dili ve Edebiyatı'],
  mat: ['Matematik', 'Geometri'],
  fen: ['Fen Bilimleri', 'Fizik', 'Kimya', 'Biyoloji'],
  sos: ['T.C. İnkılap Tarihi', 'Sosyal Bilgiler', 'Tarih'],
  din: ['Din Kültürü'],
  ing: ['İngilizce'],
};

/** Ders adının deneme anahtarı (bilinmiyorsa null) */
export function denemeDersAnahtari(ad: string): string | null {
  const n = normalizeSubject(ad || '');
  for (const [k, adlar] of Object.entries(DERS_ADLARI)) if (adlar.includes(n)) return k;
  return null;
}

export interface KarneYetkiGirdi {
  /** idare / rehberlik / ölçme değerlendirme ya da genel yönetici: sınırsız */
  genis: boolean;
  zumreBaskani: boolean;
  /** öğretmenin branşından çıkan ders adları (subjectsForBranch) */
  bransDersleri: string[];
  /** branşı rehberlik / psikolojik danışmanlık (rol verilmemiş rehber öğretmen) */
  rehberBrans?: boolean;
}

/**
 * Karnelerde görülebilecek deneme dersleri. null = hepsi (sınırsız); [] = hiçbiri (branşı denemede yok).
 * Zümre başkanı branşının zümresindeki bütün dersleri görür (ör. Fizik branşlı başkan: Fen zümresi = fen).
 */
export function karneDersleri(g: KarneYetkiGirdi): string[] | null {
  if (g.genis || g.rehberBrans) return null;
  const adlar = new Set<string>();
  for (const a of g.bransDersleri) {
    const n = normalizeSubject(a);
    adlar.add(n);
    if (g.zumreBaskani) ZUMRELER.find((z) => z.subjects.includes(n))?.subjects.forEach((x) => adlar.add(x));
  }
  const out: string[] = [];
  for (const a of adlar) {
    const k = denemeDersAnahtari(a);
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

/** Kısıtlı kişide öğrenci karnesinde açık türler (branşa göre süzülenler) */
export const KISITLI_OGRENCI_TURLERI = ['kazanim', 'plan', 'brans'] as const;
/** Kısıtlı kişide sınıf karnesinde açık tür */
export const KISITLI_SINIF_TURU = 'brans' as const;

/** Seçili branşlar izinliyle kesişir; seçim boşsa izinlilerin hepsi (izinli null ise seçim aynen) */
export function izinliBranslar(secili: string[], izinli: string[] | null): string[] {
  if (!izinli) return secili;
  const k = secili.filter((x) => izinli.includes(x));
  return k.length ? k : izinli.slice();
}

/** Deneme sonucundan izinsiz derslerin cevapları çıkarılır (ekranda / PDF'te kazara görünmesin) */
export function sonucuSuz<T extends { answers?: Record<string, string> | null }>(r: T, izinli: string[] | null): T {
  if (!izinli || !r.answers) return r;
  const answers: Record<string, string> = {};
  for (const k of izinli) if (r.answers[k] !== undefined) answers[k] = r.answers[k];
  return { ...r, answers };
}
