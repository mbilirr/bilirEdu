// Aşama 389: turnuva sıralamasının saf hesapları (sınıf sırası, kısa ad). Öğrenci sırası veritabanından gelir
// (oyun_turnuva_sira); sınıf sırası o satırlardan burada türetilir. Testi: tests/turnuva.test.ts
export interface TurnuvaSatiri {
  studentId: string;
  ad: string;
  classId: string;
  classAd: string;
  puan: number;
  dogru: number;
  toplam: number;
  oyunSayisi: number;
  sira: number;
  /** Aşama 737: öğrencinin sınıfındaki etkin öğrenci (sql/737); bilinmiyorsa 0 */
  sinifMevcut?: number;
}
export interface SinifSatiri {
  classId: string;
  classAd: string;
  oynayan: number;
  ortalama: number;
  toplamPuan: number;
  /** Aşama 737: sınıftaki etkin öğrenci (0 = bilinmiyor) */
  mevcut: number;
  /** Aşama 737: katılım yüzdesi (oynayan / mevcut); mevcut bilinmiyorsa null */
  katilim: number | null;
  /** Aşama 737: sınıf puanı = ortalama × katılım oranı (mevcut bilinmiyorsa ortalama) */
  puan: number;
  sira: number;
}

/**
 * Sınıf sırası (Aşama 737, B11-02): oynayan öğrencilerin ORTALAMA puanı × KATILIM oranı. Yalnız ortalama alınınca
 * 2 kişinin oynadığı sınıf 30 kişinin oynadığı sınıfı geçebiliyordu; oynamayan öğrenci artık sınıfın puanını düşürür.
 * Kalabalık sınıf da öne geçmez (toplam değil ortalama). Eşitlikte çok oynayan önde, aynı puan aynı sırayı paylaşır.
 */
export function sinifSirasi(satirlar: TurnuvaSatiri[]): SinifSatiri[] {
  const m = new Map<string, { classId: string; classAd: string; oynayan: number; toplamPuan: number; mevcut: number }>();
  for (const s of satirlar) {
    const k = s.classId || s.classAd;
    const x = m.get(k) || { classId: s.classId, classAd: s.classAd, oynayan: 0, toplamPuan: 0, mevcut: 0 };
    x.oynayan += 1;
    x.toplamPuan += s.puan;
    x.mevcut = Math.max(x.mevcut, s.sinifMevcut || 0);
    m.set(k, x);
  }
  const l = [...m.values()]
    .map((x) => {
      const ortalama = x.oynayan ? Math.round(x.toplamPuan / x.oynayan) : 0;
      const mevcut = Math.max(x.mevcut, x.mevcut ? x.oynayan : 0); // sınıf değiştiren öğrenci: oynayan mevcuttan çok olamaz
      const oran = mevcut ? x.oynayan / mevcut : null;
      return { ...x, mevcut, ortalama, katilim: oran === null ? null : Math.round(oran * 100), puan: oran === null ? ortalama : Math.round(ortalama * oran), sira: 0 };
    })
    .sort((a, b) => b.puan - a.puan || b.oynayan - a.oynayan || a.classAd.localeCompare(b.classAd, 'tr'));
  l.forEach((x, i) => {
    const onceki = l[i - 1];
    x.sira = onceki && onceki.puan === x.puan && onceki.oynayan === x.oynayan ? onceki.sira : i + 1;
  });
  return l;
}

/** Tahtada gösterim için kısa ad: "Ayşe Nur Yılmaz" → "Ayşe Nur Y." */
export function kisaAd(ad: string): string {
  const p = ad.trim().split(/\s+/).filter(Boolean);
  if (p.length < 2) return p[0] || '';
  const son = p[p.length - 1];
  return /\.$/.test(son) ? p.join(' ') : `${p.slice(0, -1).join(' ')} ${son.charAt(0).toLocaleUpperCase('tr-TR')}.`;
}
