// ============================================================================
// Aşama 642: OYUN ÖZETLERİ — saf hesaplar (ekran ve test aynı işlevleri kullanır)
//   • cevapOzeti   : bir oyunun cevaplarından kazanım ve soru başına doğru oranı, soru başı süre
//   • katilimHaritasi / oyunlarimOzeti : Oyunlarım listesi (bitiren / süren, başarı) ve dört sayı kartı
//   • okulOzeti    : idarenin okul görünümü (öğretmene ve sınıfa göre katılım ve başarı)
// Başarı = bitirilen denemelerde doğru / cevaplanan (puan değil; oyun türleri arasında karşılaştırılabilir).
// Katılım = oyunu bitiren öğrenci / oyunun sınıfındaki etkin öğrenci.
// Aşama 740 (K3): ortalama başarıya yalnız bilgi ölçen türler katılır; hafıza ve çark "pekiştirme" (lib/oyunTurleri).
// ============================================================================
import { pekistirmeMi } from './oyunTurleri';

export interface CevapSatiri {
  soruId: string | null;
  kazanim: string | null;
  dogru: boolean;
  sureMs: number;
}
export interface OranSatiri {
  dogru: number;
  toplam: number;
}
export interface CevapOzeti {
  /** zayıftan güçlüye */
  kazanimlar: Array<OranSatiri & { kod: string }>;
  /** en çok yanlış yapılan üstte */
  sorular: Array<OranSatiri & { soruId: string }>;
  /** soru başı ortalama süre (sn); süre tutulmayan türlerde null */
  ortSureSn: number | null;
}
export interface SoruMetni {
  id: string;
  no: number;
  metin: string;
  kazanim: string | null;
  /** Aşama 738: anahtar düzeltme penceresi için (yalnız çoktan seçmeli; öğretmen / idare okur) */
  siklar?: string[];
  dogru?: number | null;
  /** Aşama 738: öğretmen "herkese doğru say" dedi */
  herkese?: boolean;
}

/** Aşama 738 (Ö4-2): bu kadar cevaptan sonra doğru oranı ANAHTAR_SUPHE_ORAN'ın altındaki soruda "anahtarı kontrol edin" */
export const ANAHTAR_SUPHE_EN_AZ = 5;
export const ANAHTAR_SUPHE_ORAN = 20;
export const anahtarSuphesi = (s: OranSatiri): boolean => s.toplam >= ANAHTAR_SUPHE_EN_AZ && (yuzde(s.dogru, s.toplam) ?? 100) < ANAHTAR_SUPHE_ORAN;
export interface KatilimSatiri {
  oyunId: string;
  studentId: string;
  bitti: boolean;
  dogru: number;
  toplam: number;
  /** Aşama 735: sorulan soru (yoksa toplam) */
  sorulan?: number | null;
  baslangic: string;
}
export interface OyunKatilim {
  bitti: number;
  suruyor: number;
  dogru: number;
  toplam: number;
}
/** Oyun listesi ve okul özeti için gereken en az alan */
export interface OzetOyun {
  id: string;
  classId: string;
  classAd: string;
  olusturan: string;
  olusturanAd: string;
  bitis: string;
  kapaliAt: string | null;
  /** Aşama 740 (K3): pekiştirme türü (hafıza, çark) ortalama başarıya katılmaz; tür bilinmiyorsa katılır */
  mod?: string;
}

export const yuzde = (d: number, t: number): number | null => (t > 0 ? Math.round((d / t) * 100) : null);

// Aşama 735 (B21-01, B9-02): TEK KURAL — doğru oranı = doğru / SORULAN soru. Savunmada canlar bitince kalan sorular
// sorulmaz; "6 sorudan 0" değil "6 sorudan 3'ü soruldu, 0 doğru". sorulan bilinmiyorsa (735 öncesi kayıt) toplam.
export interface SonucSayilari {
  toplam: number;
  dogru: number;
  sorulan?: number | null;
}
export const sorulanSayi = (d: Pick<SonucSayilari, 'toplam' | 'sorulan'>): number =>
  d.sorulan != null && d.sorulan > 0 && d.sorulan < d.toplam ? d.sorulan : d.toplam;
/** "3'ü", "6'sı", "10'u": sayıdan sonra iyelik eki (okunuşa göre) */
export function sayiEki(n: number): string {
  const birler = ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'];
  const onlar = ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'];
  const m = Math.abs(Math.trunc(n));
  const ek = m % 10 ? birler[m % 10] : (m % 100) / 10 ? onlar[(m % 100) / 10] : m % 1000 ? 'ü' : 'i';
  return `${m}'${ek}`;
}
/** Sonuç yazısı: "6 sorudan 4 doğru" ya da (erken biten) "6 sorudan 3'ü soruldu, 0 doğru". dan: "sorudan" | "kelimeden" */
export function sonucYazisi(d: SonucSayilari, dan: string): string {
  const s = sorulanSayi(d);
  return s < d.toplam ? `${d.toplam} ${dan} ${sayiEki(s)} soruldu, ${d.dogru} doğru` : `${d.toplam} ${dan} ${d.dogru} doğru`;
}
const oran = (x: OranSatiri) => (x.toplam ? x.dogru / x.toplam : 1);

export function cevapOzeti(satirlar: CevapSatiri[]): CevapOzeti {
  const kaz = new Map<string, OranSatiri & { kod: string }>();
  const sor = new Map<string, OranSatiri & { soruId: string }>();
  let sure = 0;
  let sureN = 0;
  for (const r of satirlar) {
    if (r.kazanim) {
      const k = kaz.get(r.kazanim) || { kod: r.kazanim, dogru: 0, toplam: 0 };
      k.toplam += 1;
      if (r.dogru) k.dogru += 1;
      kaz.set(r.kazanim, k);
    }
    if (r.soruId) {
      const s = sor.get(r.soruId) || { soruId: r.soruId, dogru: 0, toplam: 0 };
      s.toplam += 1;
      if (r.dogru) s.dogru += 1;
      sor.set(r.soruId, s);
    }
    if (r.sureMs > 0) {
      sure += r.sureMs;
      sureN += 1;
    }
  }
  return {
    kazanimlar: [...kaz.values()].sort((a, b) => oran(a) - oran(b) || a.kod.localeCompare(b.kod, 'tr')),
    sorular: [...sor.values()].sort((a, b) => oran(a) - oran(b) || b.toplam - a.toplam),
    ortSureSn: sureN ? Math.round(sure / sureN / 1000) : null,
  };
}

export function katilimHaritasi(satirlar: KatilimSatiri[]): Map<string, OyunKatilim> {
  const m = new Map<string, OyunKatilim>();
  for (const r of satirlar) {
    const k = m.get(r.oyunId) || { bitti: 0, suruyor: 0, dogru: 0, toplam: 0 };
    if (r.bitti) {
      k.bitti += 1;
      k.dogru += r.dogru;
      k.toplam += sorulanSayi(r); // Aşama 735: payda sorulan soru
    } else k.suruyor += 1;
    m.set(r.oyunId, k);
  }
  return m;
}

const acikMi = (o: OzetOyun, simdi: number) => !o.kapaliAt && Date.parse(o.bitis) > simdi;

/** Haftanın başı (pazartesi 00:00, cihaz saati) */
export function haftaBasi(simdi = new Date()): Date {
  const d = new Date(simdi);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
/** Ayın ilk günü 00:00 */
export function ayBasi(simdi = new Date()): Date {
  return new Date(simdi.getFullYear(), simdi.getMonth(), 1);
}

export interface OyunlarimOzeti {
  acik: number;
  /** en yakın kapanış (açık oyunlarda) */
  enYakinBitis: string | null;
  haftaOynayan: number;
  haftaSinif: number;
  haftaMevcut: number;
  basari: number | null;
  bitenDeneme: number;
  /** Aşama 740 (K3): başarıya katılan (pekiştirme olmayan) bitirilmiş deneme */
  basariDeneme: number;
  /** Aşama 740 (K3): listede pekiştirme türünden (hafıza, çark) sonuç var */
  pekistirmeVar: boolean;
  /** açık oyunlarda henüz başlamayan öğrenci sayısı (oyun başına toplanır) */
  oynamayan: number;
}

export function oyunlarimOzeti(oyunlar: OzetOyun[], satirlar: KatilimSatiri[], mevcut: (classId: string) => number, simdi = new Date()): OyunlarimOzeti {
  const t = simdi.getTime();
  const acik = oyunlar.filter((o) => acikMi(o, t));
  const ids = new Set(oyunlar.map((o) => o.id));
  const kendi = satirlar.filter((r) => ids.has(r.oyunId));
  const harita = katilimHaritasi(kendi);
  const hb = haftaBasi(simdi).getTime();
  const sinifOf = new Map(oyunlar.map((o) => [o.id, o.classId]));
  const haftaOgr = new Set<string>();
  const haftaSiniflar = new Set<string>();
  for (const r of kendi) {
    if (Date.parse(r.baslangic) >= hb) {
      haftaOgr.add(r.studentId);
      haftaSiniflar.add(sinifOf.get(r.oyunId) || '');
    }
  }
  let dogru = 0;
  let toplam = 0;
  let biten = 0;
  let basariDeneme = 0;
  let pekistirmeVar = false;
  const pekistirme = new Set(oyunlar.filter((o) => o.mod && pekistirmeMi(o.mod)).map((o) => o.id)); // Aşama 740 (K3)
  for (const [id, k] of harita) {
    if (!pekistirme.has(id)) {
      dogru += k.dogru;
      toplam += k.toplam;
      basariDeneme += k.bitti;
    } else if (k.bitti) pekistirmeVar = true;
    biten += k.bitti;
  }
  let oynamayan = 0;
  for (const o of acik) {
    const k = harita.get(o.id);
    oynamayan += Math.max(0, mevcut(o.classId) - (k ? k.bitti + k.suruyor : 0));
  }
  const enYakin = acik.map((o) => o.bitis).sort()[0] || null;
  return {
    acik: acik.length,
    enYakinBitis: enYakin,
    haftaOynayan: haftaOgr.size,
    haftaSinif: haftaSiniflar.size,
    haftaMevcut: [...haftaSiniflar].reduce((n, c) => n + mevcut(c), 0),
    basari: yuzde(dogru, toplam),
    bitenDeneme: biten,
    basariDeneme,
    pekistirmeVar,
    oynamayan,
  };
}

export interface OkulSatiri {
  anahtar: string;
  ad: string;
  oyun: number;
  /** bitiren / sınıf mevcutları toplamı (%) */
  katilim: number | null;
  basari: number | null;
}
export interface OkulOzeti {
  oyun: number;
  ogretmen: number;
  katilanOgrenci: number;
  cevaplanan: number;
  basari: number | null;
  ogretmenler: OkulSatiri[];
  siniflar: OkulSatiri[];
}

export function okulOzeti(oyunlar: OzetOyun[], satirlar: KatilimSatiri[], mevcut: (classId: string) => number): OkulOzeti {
  const harita = katilimHaritasi(satirlar);
  const ogrenci = new Set<string>();
  let cevaplanan = 0;
  for (const r of satirlar) {
    ogrenci.add(r.studentId);
    cevaplanan += sorulanSayi(r); // Aşama 735
  }
  const grupla = (anahtar: (o: OzetOyun) => string, ad: (o: OzetOyun) => string): OkulSatiri[] => {
    const g = new Map<string, { ad: string; oyun: number; bitti: number; mevcut: number; dogru: number; toplam: number }>();
    for (const o of oyunlar) {
      const a = anahtar(o);
      const x = g.get(a) || { ad: ad(o), oyun: 0, bitti: 0, mevcut: 0, dogru: 0, toplam: 0 };
      const k = harita.get(o.id);
      x.oyun += 1;
      x.mevcut += mevcut(o.classId);
      if (k) {
        x.bitti += k.bitti;
        // Aşama 740 (K3): pekiştirme türü katılıma sayılır, başarıya sayılmaz
        if (!(o.mod && pekistirmeMi(o.mod))) {
          x.dogru += k.dogru;
          x.toplam += k.toplam;
        }
      }
      g.set(a, x);
    }
    return [...g.entries()]
      .map(([a, x]) => ({ anahtar: a, ad: x.ad, oyun: x.oyun, katilim: x.mevcut ? Math.min(100, Math.round((x.bitti / x.mevcut) * 100)) : null, basari: yuzde(x.dogru, x.toplam) }))
      .sort((p, q) => q.oyun - p.oyun || p.ad.localeCompare(q.ad, 'tr'));
  };
  let dogru = 0;
  let toplam = 0;
  const pekistirme = new Set(oyunlar.filter((o) => o.mod && pekistirmeMi(o.mod)).map((o) => o.id)); // Aşama 740 (K3)
  for (const [id, k] of harita) {
    if (pekistirme.has(id)) continue;
    dogru += k.dogru;
    toplam += k.toplam;
  }
  const ogretmenler = grupla((o) => o.olusturan || '-', (o) => o.olusturanAd || 'Yönetici');
  return {
    oyun: oyunlar.length,
    ogretmen: ogretmenler.length,
    katilanOgrenci: ogrenci.size,
    cevaplanan,
    basari: yuzde(dogru, toplam),
    ogretmenler,
    siniflar: grupla((o) => o.classId, (o) => o.classAd || '—').sort((p, q) => p.ad.localeCompare(q.ad, 'tr', { numeric: true })),
  };
}

/** Kalan süre yazısı: "bugün kapanıyor", "2 gün kaldı" */
export function kalanGun(bitis: string, simdi = new Date()): string {
  const ms = Date.parse(bitis) - simdi.getTime();
  if (!(ms > 0)) return '';
  const gun = Math.floor(ms / 86400000);
  return gun < 1 ? 'bugün kapanıyor' : `${gun} gün kaldı`;
}

/** Aşama 742 (K3): öğrencinin doğru oranı — sql/742 kuruluysa pekiştirme hariç; ölçen oyun oynamadıysa null */
export const ogrenciOrani = (o: { soru: number; dogru: number; olcum?: number; olcumDogru?: number }): number | null => {
  const payda = o.olcum ?? o.soru;
  const pay = o.olcum !== undefined ? (o.olcumDogru ?? 0) : o.dogru;
  return payda > 0 ? Math.round((pay / payda) * 100) : null;
};

/** Aşama 745 (B12-01): "Yüz doğru" rozetinin sayacı. 745 SQL'i kuruluysa doğru bilinen FARKLI soru (hafıza / çark hariç),
 *  değilse eski kural (toplam doğru). farkliDogru null = SQL kurulu değil. */
export const yuzDogruSayac = (g: { toplamDogru: number; farkliDogru: number | null }): number => g.farkliDogru ?? g.toplamDogru;
export const yuzDogruNotu = (g: { farkliDogru: number | null }): string => (g.farkliDogru === null ? 'Toplam 100 doğru' : '100 farklı soruyu doğru bil');
