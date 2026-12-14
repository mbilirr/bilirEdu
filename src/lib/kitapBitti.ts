// Aşama 701: kitap bitince "Tebrikler" bildirimi — aynı kitap + aynı öğrenciler için bu tarayıcıda bir kez
import { basariBildir } from './bildirim';
import { kitapAdiAnahtar } from './kitapSayfa';

const KUTLAMA_KEY = 'edu_kitap_bitti_v1';
export function bittiKutla(title: string, studentIds: string[]): void {
  const k = `${kitapAdiAnahtar(title)}|${Array.from(new Set(studentIds)).sort().join(',')}`;
  let liste: string[] = [];
  try {
    liste = JSON.parse(localStorage.getItem(KUTLAMA_KEY) || '[]');
  } catch {
    liste = [];
  }
  if (liste.includes(k)) return;
  try {
    localStorage.setItem(KUTLAMA_KEY, JSON.stringify([...liste, k].slice(-300)));
  } catch {
    /* depolama kapalı: yine de kutlanır */
  }
  basariBildir('Tebrikler, kitabı bitirdiniz!', `“${title}” kitabının bütün sayfaları ödev olarak verildi.`);
}
