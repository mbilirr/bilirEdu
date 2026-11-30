// ============================================================================
// Aşama 430: Word dosyasını tarayıcıda okuyup plan + bulunan ders / düzey / hafta (dosya hiçbir yere yüklenmez).
// ============================================================================
import { docxBloklari } from '../../../lib/dersPlani/docx';
import { dersPlaniOku, type DersPlani } from '../../../lib/dersPlani/okuyucu';
import { haftaAraligi, planDersi, planHaftasi, sinifDuzeyi } from '../../../lib/dersPlani/hafta';

export interface OkunanPlan {
  dosya: string;
  plan: DersPlani | null;
  ders: string;
  duzey: number | null;
  hafta: number[];
  hata: string;
}
/** Dosya sınırı: 8 MB (planlar genelde 50–150 KB) */
const EN_BUYUK = 8 * 1024 * 1024;

export async function planDosyasiOku(f: File): Promise<OkunanPlan> {
  const bos = { dosya: f.name, plan: null, ders: '', duzey: null, hafta: [] as number[] };
  if (!/\.docx$/i.test(f.name)) return { ...bos, hata: 'Word (.docx) değil' };
  if (f.size > EN_BUYUK) return { ...bos, hata: 'Dosya çok büyük (en çok 8 MB)' };
  try {
    const plan = dersPlaniOku(await docxBloklari(await f.arrayBuffer()));
    return {
      dosya: f.name,
      plan,
      ders: planDersi(plan, f.name),
      duzey: sinifDuzeyi(plan, f.name),
      hafta: planHaftasi(plan, f.name),
      hata: plan.dersler.length ? '' : 'Plan değil (ders bulunamadı)',
    };
  } catch {
    return { ...bos, hata: 'Okunamadı' };
  }
}

/** Hafta seçenekleri: "6-7" → 6.–7. hafta; değer tarih aralığına çevrilir */
export const haftaDegeri = (h: number[]) => h.join('-');
export const haftaCoz = (v: string): number[] => (v ? v.split('-').map(Number).filter((n) => n >= 1 && n <= 40) : []);
export const haftaTarihleri = (yilBas: string, h: number[]) => (h.length ? haftaAraligi(yilBas, h) : null);
