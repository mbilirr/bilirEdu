// ============================================================================
// Aşama 624: ÖDEV KONTROL DURUMLARI — tek kaynak (ad, renk, sıra) ve Ödev Kontrol / Veliye gönder hesapları.
// Sunucudaki karşılığı api/mail.js (ODEV_DURUM_SMS, odevSonucu, odevSmsMetinleri); kural değişirse ikisi birlikte.
// ============================================================================
import type { ClassGroup, Homework, HomeworkCheckStatus, HomeworkSubmission, Student } from '../types';
import { ogrenciTeslimEtti } from './odevTeslimZamani';
import { odevHedefIdleri } from '../services/satirDonusumleri'; // Aşama 710

export const ODEV_DURUM_SIRASI: HomeworkCheckStatus[] = ['yapti', 'yapmadi', 'eksik', 'getirmedi', 'gelmedi', 'izinli'];

/** secili: işaretli düğme ve çip (yumuşak zemin + renkli yazı; koyu temada da okunur) · yazi: sayaç rengi */
export const ODEV_DURUM: Record<HomeworkCheckStatus, { ad: string; secili: string; yazi: string }> = {
  yapti: { ad: 'Yaptı', secili: 'bg-success-soft text-success-fg border-success/40', yazi: 'text-success-fg' },
  yapmadi: { ad: 'Yapmadı', secili: 'bg-danger-soft text-danger-fg border-danger/40', yazi: 'text-danger-fg' },
  eksik: { ad: 'Eksik', secili: 'bg-warning-soft text-warning-fg border-warning/40', yazi: 'text-warning-fg' },
  // Aşama 718 (B3-10): marka rengi değil anlam rengi (uyarı)
  getirmedi: { ad: 'Getirmedi', secili: 'bg-warning-soft text-warning-fg border-warning/40', yazi: 'text-warning-fg' },
  gelmedi: { ad: 'Gelmedi', secili: 'bg-surface-3 text-fg border-line-strong', yazi: 'text-fg-2' },
  izinli: { ad: 'İzinli', secili: 'bg-info-soft text-info-fg border-info/40', yazi: 'text-info-fg' },
};

/** SMS'te yazan sonuç (sunucudaki ODEV_DURUM_SMS ile aynı) */
export const ODEV_DURUM_SMS: Record<HomeworkCheckStatus, string> = {
  yapti: 'YAPILDI',
  yapmadi: 'YAPILMADI',
  eksik: 'EKSİK YAPILDI',
  getirmedi: 'GETİRİLMEDİ',
  gelmedi: 'ÖĞRENCİ DERSTE YOKTU',
  izinli: 'İZİNLİ',
};

/** Kayıtlı sonuç: öğretmen işaretlediyse o; işaret yoksa öğrencinin gerçek teslimi "Yaptı" sayılır.
 *  Aşama 709 (tek durum sözlüğü): BÜTÜN ekranlar (Ödev kontrolü, Tüm ödevler, ayrıntı penceresi, öğrenci ve öğretmen
 *  ana sayfası, raporlar) bu kuraldan sayar. Boş satır ya da öğretmenin işaretiyle açılıp işareti kalkmış satır sayılmaz. */
export function kayitliSonuc(sub?: HomeworkSubmission): HomeworkCheckStatus | '' {
  if (!sub) return '';
  if (sub.checkStatus) return sub.checkStatus;
  return ogrenciTeslimEtti(sub) ? 'yapti' : '';
}

/** Aşama 709 (B4-03): öğrencinin kendi teslimi son tarihten sonra mı geldi (veliye "GEÇ YAPILDI") */
export function gecTeslimMi(sub?: HomeworkSubmission): boolean {
  return !!sub && sub.status === 'late' && ogrenciTeslimEtti(sub);
}

/** SMS / e-postada yazan sonuç; geç yapılan teslim ayrıca belirtilir (sunucudaki odevSonucYazisi ile aynı) */
export function sonucYazisi(durum: HomeworkCheckStatus, gec?: boolean): string {
  return gec && durum === 'yapti' ? 'GEÇ YAPILDI' : ODEV_DURUM_SMS[durum];
}

/** Ödevin hedef öğrencileri üzerinden tek özet (Tüm ödevler şeridi, ayrıntı penceresi): durum sayıları, hedef,
 *  yaptı ve yapma oranı (Eksik ayrı sayılır, orana girmez: kurum raporu ve müdür ekranıyla aynı, B16-01).
 *  İzinli öğrenci oranın paydasından çıkar. Hedef dışı kayıtlar sayılmaz (B8-02). */
export interface OdevOzeti {
  sayilar: Record<HomeworkCheckStatus, number> & { bos: number };
  hedef: number;
  isaretli: number;
  yapti: number;
  gec: number;
  oran: number | null;
}
export function odevOzeti(hwId: string, ogrenciler: Student[], harita: Map<string, HomeworkSubmission>): OdevOzeti {
  const sayilar = durumSayilari(hwId, ogrenciler, harita);
  let gec = 0;
  for (const s of ogrenciler) if (gecTeslimMi(harita.get(teslimAnahtari(hwId, s.id)))) gec++;
  const yapti = sayilar.yapti;
  const payda = ogrenciler.length - sayilar.izinli;
  return {
    sayilar,
    hedef: ogrenciler.length,
    isaretli: ogrenciler.length - sayilar.bos,
    yapti,
    gec,
    oran: payda > 0 ? Math.round((yapti / payda) * 100) : null,
  };
}

/** Teslimler ödev + öğrenci anahtarıyla bir kez dizinlenir (satır başına bütün listeyi taramamak için) */
export const teslimAnahtari = (homeworkId: string, studentId: string) => `${homeworkId}|${studentId}`;
export function teslimHaritasi(submissions: HomeworkSubmission[]): Map<string, HomeworkSubmission> {
  const m = new Map<string, HomeworkSubmission>();
  for (const s of submissions) m.set(teslimAnahtari(s.homeworkId, s.studentId), s);
  return m;
}

/** Ödevin verildiği sınıflar (kişiye özel ödevde öğrencilerin sınıfları) */
export function odevSinifIdleri(hw: Homework, students: Student[]): string[] {
  const hedef = odevHedefIdleri(hw); // Aşama 710: dondurulmuş liste ya da seçili öğrenciler
  if (hedef) {
    const ids = new Set(hedef);
    return Array.from(new Set(students.filter((s) => ids.has(s.id)).map((s) => s.classId).filter(Boolean)));
  }
  const t = (hw.targetClassIds || []).filter(Boolean);
  if (t.length) return Array.from(new Set(t));
  if (hw.classId && hw.classId !== 'class-default') return [hw.classId];
  // Aşama 718 (B6-03): hedefi yazılmamış çok eski ödev hiçbir sınıfın değil (veritabanı izni ve öğrenci ekranıyla aynı);
  // eskiden Ödev kontrolünde bütün sınıfların öğrencileriyle görünüyordu
  void students;
  return [];
}

// Aşama 692 (Sistem Hızı): localeCompare(x, 'tr') her karşılaştırmada yeni bir sıralayıcı kurar (Ödev Kontrol açılışında
// binlerce kez). Aynı dil ve ayarla tek sıralayıcı kullanılır: sıra birebir aynıdır (ECMA-402: localeCompare = Intl.Collator).
const trKarsilastir = new Intl.Collator('tr').compare;

/** Ödevin öğrencileri (sınıf sırası, sonra ad) */
export function odevOgrencileri(hw: Homework, students: Student[], classes: ClassGroup[]): Student[] {
  let list: Student[];
  const hedef = odevHedefIdleri(hw); // Aşama 710
  if (hedef) {
    const ids = new Set(hedef);
    list = students.filter((s) => ids.has(s.id));
  } else {
    const sinif = new Set(odevSinifIdleri(hw, students));
    list = students.filter((s) => sinif.has(s.classId));
  }
  const sira = new Map(classes.map((c, i) => [c.id, i] as const));
  const ad = new Map(classes.map((c) => [c.id, c.name] as const));
  return [...list].sort(
    (a, b) =>
      (sira.get(a.classId) ?? 1e6) - (sira.get(b.classId) ?? 1e6) ||
      trKarsilastir(ad.get(a.classId) || '', ad.get(b.classId) || '') ||
      trKarsilastir(a.name, b.name)
  );
}

export interface SinifOzeti {
  id: string;
  ad: string;
  toplam: number;
  isaretli: number;
}
/** Ödevin her sınıfında işaretli / toplam (sınıf hapları ve sekmeler) */
export function sinifOzetleri(hw: Homework, ogrenciler: Student[], harita: Map<string, HomeworkSubmission>, classes: ClassGroup[]): SinifOzeti[] {
  const ad = new Map(classes.map((c) => [c.id, c.name] as const));
  const m = new Map<string, SinifOzeti>();
  for (const s of ogrenciler) {
    const o = m.get(s.classId) || { id: s.classId, ad: ad.get(s.classId) || s.className || 'Sınıfsız', toplam: 0, isaretli: 0 };
    o.toplam++;
    if (kayitliSonuc(harita.get(teslimAnahtari(hw.id, s.id)))) o.isaretli++;
    m.set(s.classId, o);
  }
  return Array.from(m.values());
}

// Aşama 705 (Sistem Hızı): Ödev Kontrol her çizimde görünen HER şerit için öğrencileri süzüp Türkçe sıralıyordu
// (odevOgrencileri + sinifOzetleri); telefonda büyük kurumda 0,5 sn. Bu, veri gelirken başka bölüme geçişi de tutuyordu.
// Aşağıdaki iki işlev AYNI sonucu (aynı sınıflar, aynı sıra, aynı sayılar) sıralamadan üretir; testi odevOzet705.test.ts.

/** Bir kez kurulan dizin: öğrencinin sırası ve sınıfı, sınıfa göre öğrenciler, her sınıf listesi */
export interface OdevDizini {
  sira: Map<string, number>;
  ad: Map<string, string>;
  sinifOgr: Map<string, Student[]>;
  idx: Map<Student, number>;
  /** ada göre sıra (Türkçe; eşit adda özgün sıra): sınıfın "ilk öğrencisi" tek sayı karşılaştırmasıyla bulunur */
  adSirasi: Map<Student, number>;
  byId: Map<string, Student[]>;
  hepsi: string[];
}
export function odevDizini(students: Student[], classes: ClassGroup[]): OdevDizini {
  const sinifOgr = new Map<string, Student[]>();
  const idx = new Map<Student, number>();
  const byId = new Map<string, Student[]>();
  students.forEach((s, i) => {
    idx.set(s, i);
    const l = sinifOgr.get(s.classId);
    if (l) l.push(s);
    else sinifOgr.set(s.classId, [s]);
    const b = byId.get(s.id);
    if (b) b.push(s);
    else byId.set(s.id, [s]);
  });
  const adSirasi = new Map<Student, number>();
  students
    .map((s, i) => [s, i] as const)
    .sort((a, b) => trKarsilastir(a[0].name, b[0].name) || a[1] - b[1])
    .forEach(([s], r) => adSirasi.set(s, r));
  return {
    sira: new Map(classes.map((c, i) => [c.id, i] as const)),
    ad: new Map(classes.map((c) => [c.id, c.name] as const)),
    sinifOgr,
    idx,
    adSirasi,
    byId,
    hepsi: Array.from(new Set(students.map((s) => s.classId).filter(Boolean))),
  };
}

/** odevSinifIdleri ile aynı sonuç; öğrenci listesini her ödevde baştan taramaz */
export function odevSinifIdleriHizli(hw: Homework, d: OdevDizini): string[] {
  const hedef = odevHedefIdleri(hw); // Aşama 710
  if (hedef) {
    const secili: Student[] = [];
    for (const id of new Set(hedef)) for (const s of d.byId.get(id) || []) secili.push(s);
    secili.sort((a, b) => d.idx.get(a)! - d.idx.get(b)!);
    return Array.from(new Set(secili.map((s) => s.classId).filter(Boolean)));
  }
  const t = (hw.targetClassIds || []).filter(Boolean);
  if (t.length) return Array.from(new Set(t));
  if (hw.classId && hw.classId !== 'class-default') return [hw.classId];
  return []; // Aşama 718 (B6-03): odevSinifIdleri ile aynı
}

/** Teslimler ödeve göre bir kez gruplanır (öğrenci başına "ödev|öğrenci" anahtarı kurmamak için) */
export function teslimDizini(submissions: Iterable<HomeworkSubmission>): Map<string, Map<string, HomeworkSubmission>> {
  const m = new Map<string, Map<string, HomeworkSubmission>>();
  for (const t of submissions) {
    let h = m.get(t.homeworkId);
    if (!h) m.set(t.homeworkId, (h = new Map()));
    h.set(t.studentId, t); // teslimHaritasi gibi: aynı anahtarda sonuncusu kalır
  }
  return m;
}

/** sinifOzetleri(hw, odevOgrencileri(hw, students, classes), harita, classes) ile aynı sonuç */
export function odevSinifOzetleriHizli(
  hw: Homework,
  d: OdevDizini,
  harita: Map<string, HomeworkSubmission>,
  tDizin?: Map<string, Map<string, HomeworkSubmission>>
): SinifOzeti[] {
  const hwTeslim = tDizin ? tDizin.get(hw.id) : undefined;
  const teslimOf = (sid: string) => (tDizin ? hwTeslim?.get(sid) : harita.get(teslimAnahtari(hw.id, sid)));
  let list: Student[];
  const hedef = odevHedefIdleri(hw); // Aşama 710
  if (hedef) {
    list = [];
    for (const id of new Set(hedef)) for (const s of d.byId.get(id) || []) list.push(s);
  } else {
    list = [];
    for (const c of new Set(odevSinifIdleriHizli(hw, d))) for (const s of d.sinifOgr.get(c) || []) list.push(s);
  }
  // sınıf başına: sayılar + sıralı listede o sınıfın İLK öğrencisi (ad, eşitse özgün sıra) — sınıfın yeri ve adı ondan
  const m = new Map<string, { o: SinifOzeti; ilk: Student }>();
  for (const s of list) {
    let g = m.get(s.classId);
    if (!g) {
      g = { o: { id: s.classId, ad: '', toplam: 0, isaretli: 0 }, ilk: s };
      m.set(s.classId, g);
    } else if (d.adSirasi.get(s)! < d.adSirasi.get(g.ilk)!) g.ilk = s;
    g.o.toplam++;
    if (kayitliSonuc(teslimOf(s.id))) g.o.isaretli++;
  }
  const gruplar = Array.from(m.values());
  gruplar.sort(
    (a, b) =>
      (d.sira.get(a.o.id) ?? 1e6) - (d.sira.get(b.o.id) ?? 1e6) ||
      trKarsilastir(d.ad.get(a.o.id) || '', d.ad.get(b.o.id) || '') ||
      d.adSirasi.get(a.ilk)! - d.adSirasi.get(b.ilk)!
  );
  return gruplar.map((g) => ({ ...g.o, ad: d.ad.get(g.o.id) || g.ilk.className || 'Sınıfsız' }));
}

export function durumSayilari(hwId: string, ogrenciler: Student[], harita: Map<string, HomeworkSubmission>): Record<HomeworkCheckStatus, number> & { bos: number } {
  const t = { yapti: 0, yapmadi: 0, eksik: 0, getirmedi: 0, gelmedi: 0, izinli: 0, bos: 0 };
  for (const s of ogrenciler) {
    const d = kayitliSonuc(harita.get(teslimAnahtari(hwId, s.id)));
    if (d) t[d]++;
    else t.bos++;
  }
  return t;
}

export interface VeliAdayi {
  ogrenci: Student;
  sonuclar: Array<{ hw: Homework; durum: HomeworkCheckStatus; gec?: boolean }>;
}
/** Seçilen sonuçlara ve sınıflara uyan öğrenciler (Veliye gönder panelinin listesi) */
export function veliAdaylari(
  hws: Homework[],
  students: Student[],
  classes: ClassGroup[],
  harita: Map<string, HomeworkSubmission>,
  durumlar: Set<HomeworkCheckStatus>,
  siniflar: Set<string>
): VeliAdayi[] {
  const by = new Map<string, VeliAdayi>();
  for (const hw of hws)
    for (const s of odevOgrencileri(hw, students, classes)) {
      if (!siniflar.has(s.classId)) continue;
      const sub = harita.get(teslimAnahtari(hw.id, s.id));
      const d = kayitliSonuc(sub);
      if (!d || !durumlar.has(d)) continue;
      const a = by.get(s.id) || { ogrenci: s, sonuclar: [] };
      a.sonuclar.push({ hw, durum: d, ...(d === 'yapti' && gecTeslimMi(sub) ? { gec: true } : {}) }); // Aşama 709
      by.set(s.id, a);
    }
  return Array.from(by.values());
}

const AYLAR_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export function kisaTarih(due?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(due || ''));
  return m ? `${Number(m[3])} ${AYLAR_KISA[Number(m[2]) - 1] || ''}`.trim() : '';
}

// Aşama 719 (B4-04): SMS parça tahmini. GSM 7 bit alfabesi dışında bir harf (ş, ğ, ı, İ …) varsa metin UCS-2 gider:
// tek SMS 70, çok parçalıda parça başı 67 karakter; yoksa 160 / 153. Sağlayıcı Türkçe kodlama kullanıyorsa daha az
// parça olabilir; bu yüzden ekranda "en çok" diye yazılır. GSM genişletilmiş harfleri ({ } [ ] ~ \ | ^ €) 2 sayılır.
const GSM7 = new Set(Array.from('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'));
const GSM7_EK = new Set(Array.from('^{}\\[~]|€'));
export function smsParcaTahmini(metin: string): { karakter: number; parca: number; turkce: boolean } {
  const harfler = Array.from(metin);
  const turkce = harfler.some((c) => !GSM7.has(c) && !GSM7_EK.has(c));
  const karakter = turkce ? harfler.length : harfler.reduce((t, c) => t + (GSM7_EK.has(c) ? 2 : 1), 0);
  const tek = turkce ? 70 : 160;
  const cok = turkce ? 67 : 153;
  return { karakter: harfler.length, parca: karakter === 0 ? 0 : karakter <= tek ? 1 : Math.ceil(karakter / cok), turkce };
}

/** SMS önizlemesi (sunucudaki odevSmsMetinleri ile aynı biçim; öğrenci adı yok) */
export function smsOnizleme(sonuclar: Array<{ hw: Homework; durum: HomeworkCheckStatus; gec?: boolean }>, ogrenciye: boolean, birlestir: boolean): string[] {
  const bas = ogrenciye ? 'Sevgili öğrencimiz, ' : 'Sayın veli, öğrencinizin ';
  const son = ' Ayrıntı: https://www.biliredu.com';
  const x = sonuclar.map((s) => ({ ders: (s.hw.subject || 'Ödev').slice(0, 40), tarih: kisaTarih(s.hw.dueDate), durum: s.durum, yazi: sonucYazisi(s.durum, s.gec) })); // Aşama 709: geç yapılan ayrıca
  if (!birlestir || x.length === 1)
    return x.map((o) => `${bas}${o.ders} dersi ${o.tarih ? `${o.tarih} son teslimli ` : ''}ödev${ogrenciye ? 'in' : 'i'} kontrol edildi: ${o.yazi}.${son}`.slice(0, 300));
  const metin = (g: typeof x) => `${bas}ödev sonuçlar${ogrenciye ? 'ın' : 'ı'}: ${g.map((o) => `${o.ders}${o.tarih ? ` ${o.tarih}` : ''}: ${o.yazi}`).join('; ')}.${son}`;
  const out: string[] = [];
  let g: typeof x = [];
  for (const o of x) {
    if (g.length && metin([...g, o]).length > 300) {
      out.push(metin(g));
      g = [];
    }
    g.push(o);
  }
  if (g.length) out.push(metin(g).slice(0, 300));
  return out;
}

/**
 * Aşama 718 (B2-05): kazanımlar iki alanda tutulur (form: "F.8.1.1 Hücre bölünmesini açıklar.", sütun: "F.8.1.1").
 * Aynı kazanım iki kez yazılmaz: kod, kodla başlayan metin varsa atlanır; kısa olan kod uzun metinle değiştirilir.
 */
export function kazanimlariBirlestir(metinler?: string[] | null, kodlar?: string[] | null): string[] {
  const out: string[] = [];
  for (const x of [...(metinler || []), ...(kodlar || [])]) {
    const t = String(x || '').trim();
    if (!t) continue;
    const i = out.findIndex((o) => o === t || o.startsWith(`${t} `) || t.startsWith(`${o} `));
    if (i < 0) out.push(t);
    else if (t.length > out[i].length) out[i] = t;
  }
  return out;
}
