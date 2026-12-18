import { useEffect, useSyncExternalStore } from 'react';
import type { Etut } from '../types';
import { bekleyenlerim, type Bekleyen } from '../services/dersService';
import { isEtutAttendanceMissing } from './etutTiming';

// ============================================================================
// Aşama 776: BEKLEYEN YOKLAMA SAYISI (sol menüdeki "Yoklama" düğmesi)
// Öğretmenin alınmamış ders ve etüt yoklamalarını sayar; sayı 0 iken düğme hiç görünmez.
// - Ders: ana sayfanın kullandığı aynı okuma (bekleyenlerim, YALNIZ OKUR). Ana sayfa açıkken onun okuduğu liste
//   buraya da yazılır (ikinci okuma yapılmaz); başka sayfalarda sayfa değişince (en çok dakikada bir) ve 5 dakikada bir okunur.
// - Etüt: uygulamada zaten yüklü etüt listesinden hesaplanır (ek okuma yok); kural ana sayfadakiyle aynı (son 14 gün).
// - Düğmeye basınca ana sayfa açılır ve en eski bekleyen yoklamanın penceresi doğrudan açılır (yoklamaIste).
// ============================================================================

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

let ders: Bekleyen[] = [];
let etutSay = 0;
let sonOkuma = 0;
let okunuyor = false;
const dinleyenler = new Set<() => void>();
const duyur = () => dinleyenler.forEach((f) => f());

/** ana sayfanın okuduğu ders listesi (ikinci kez okunmasın) */
export function bekleyenDersYaz(liste: Bekleyen[]): void {
  ders = liste;
  sonOkuma = Date.now();
  duyur();
}

/** son 14 günde yoklaması alınmamış, bu öğretmene ait etüt sayısı (ana sayfa "Sizi bekleyenler" ile aynı kural) */
export function eksikEtutSay(etuts: Etut[], benimMi: (e: Etut) => boolean, simdi: Date = new Date()): number {
  const bugun = ymd(simdi);
  const sinir = ymd(new Date(simdi.getTime() - 14 * 86400000));
  return etuts.filter((e) => e.date >= sinir && e.date <= bugun && benimMi(e) && isEtutAttendanceMissing(e, simdi)).length;
}

async function dersOku(zorla = false): Promise<void> {
  if (okunuyor || (!zorla && Date.now() - sonOkuma < 60_000)) return;
  okunuyor = true;
  try {
    bekleyenDersYaz(await bekleyenlerim());
  } catch {
    // okunamadı (bağlantı ya da kurulum): düğme eski sayıyla kalır, sayfa bozulmaz
  } finally {
    okunuyor = false;
  }
}

/** App: kaynağı besler. acik = öğretmen oturumu ve Dersler bölümü açık; sayfa = sekme (değişince yeniden okunur) */
export function useBekleyenYoklamaKaynagi(acik: boolean, dersAcik: boolean, etutSayisi: number, sayfa: string): void {
  useEffect(() => {
    if (etutSay !== etutSayisi) {
      etutSay = etutSayisi;
      duyur();
    }
  }, [etutSayisi]);
  useEffect(() => {
    if (!acik || !dersAcik) {
      if (ders.length) bekleyenDersYaz([]);
      return;
    }
    void dersOku();
  }, [acik, dersAcik, sayfa]);
  useEffect(() => {
    if (!acik || !dersAcik) return;
    const t = setInterval(() => document.visibilityState === 'visible' && void dersOku(true), 5 * 60_000);
    return () => clearInterval(t);
  }, [acik, dersAcik]);
}

const toplam = () => ders.length + etutSay;
const abone = (f: () => void) => {
  dinleyenler.add(f);
  return () => {
    dinleyenler.delete(f);
  };
};
/** menüdeki sayı (0 = düğme yok) */
export const useBekleyenYoklamaSayisi = (): number => useSyncExternalStore(abone, toplam, () => 0);

// ---- düğmeden ana sayfaya istek: ana sayfa (açıksa hemen, değilse açılınca) en eski bekleyen yoklamayı açar
let istekNo = 0;
let islenenNo = 0;
const istekAl = () => istekNo;
export const yoklamaIste = (): void => {
  istekNo += 1;
  duyur();
};
/** ana sayfa: işlenmemiş istek varsa true döner ve isteği kapatır (bir istek bir kez açılır) */
export const yoklamaIstegiAl = (): boolean => {
  if (istekNo <= islenenNo) return false;
  islenenNo = istekNo;
  return true;
};
/** ana sayfa: istek gelince yeniden çizilsin diye */
export const useYoklamaIstekNo = (): number => useSyncExternalStore(abone, istekAl, () => 0);
