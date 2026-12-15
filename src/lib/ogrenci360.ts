// ============================================================================
// Aşama 435: ÖĞRENCİ 360° KARNESİ — hesap kuralları (saf işlevler; ekran ve yazdırma aynı yerden beslenir)
// Ham veri veritabanındaki ogrenci_360() işlevinden gelir (veli görünümüyle aynı kaynaklar). Burada yalnız özet,
// oran ve "dikkat" şeridi hesaplanır. Dikkat kural tabanlıdır (yapay zekâ yok); eşikler aşağıda tek yerde.
// ============================================================================
import { dersKisa } from './dersKisa';

export type Kart360 = 'devam' | 'odev' | 'soru' | 'etut' | 'plan' | 'deneme' | 'not' | 'oyun';
export type GunDurum = 'yok' | 'tam' | 'ozursuz' | 'eksik' | 'izin';

/** Dikkat şeridi eşikleri (Aşama 435 raporu: devam %90, ödev %50, etüde 2 kez gelmeme, denemede 5 net düşüş, plan %50) */
export const ESIK = { devam: 90, odev: 50, etutGelmedi: 2, denemeDusus: 5, plan: 50 } as const;

export interface Ozet360 {
  ogrenci: { id: string; ad: string; no: string; sinif: string; sinifOgretmeni: string };
  bas: string;
  bit: string;
  kartlar: Kart360[];
  devam: null | {
    ders: number; gelmedi: number; gec: number; izinliDers: number; oran: number | null; ozursuzGun: number; izinGun: number;
    serit: Array<{ t: string; d: GunDurum }>; dersler: Array<{ ad: string; kisa: string; gelmedi: number; gec: number; toplam: number }>;
  };
  // Aşama 709: teslim = "Yaptı" (öğretmen işareti ya da işaretsiz gerçek teslim); eksik / yapmadi ayrı; İzinli oran dışı
  odev: null | { verilen: number; teslim: number; eksik: number; yapmadi: number; gec: number; deg: number; oran: number | null; son: Array<{ b: string; d: string; son: string; durum: string; ton: string }> };
  etut: null | { toplam: number; geldi: number; gelmedi: number; yaklasan: number; dersler: Array<{ ad: string; n: number }>; son: Array<{ d: string; k: string; t: string; durum: string; ton: string }> };
  plan: null | { haftalar: Array<{ w: string; oran: number }>; ortalama: number | null; sonHafta: number | null };
  soru: null | { toplam: number; gun: number; dersler: Array<{ ad: string; n: number }>; kitap: number };
  deneme: null | { liste: Array<{ ad: string; t: string; net: number | null; puan: number | null }>; sonNet: number | null; degisim: number | null; puan: number | null };
  not: null | { liste: Array<{ ad: string; tur: string; puan: number; max: number; t: string }>; ortalama: number | null };
  oyun: null | { n: number; oran: number | null };
  dikkat: string[];
}

const sayi = (x: unknown): number => (Number.isFinite(Number(x)) ? Number(x) : 0);
const nsayi = (x: unknown): number | null => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const yuzde = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 100) : null);
const dizi = (x: unknown): any[] => (Array.isArray(x) ? x : []);
const metin = (x: unknown): string => (typeof x === 'string' ? x : x == null ? '' : String(x));
const gunEkle = (ymd: string, n: number): string => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const ETUT_DURUM: Record<string, [string, string]> = {
  present: ['Geldi', 'text-success-fg'],
  late: ['Geç geldi', 'text-warning-fg'],
  absent: ['Gelmedi', 'text-danger-fg'],
  excused: ['İzinli', 'text-muted'],
};

/** Ham veriden karne özeti. bugun: YYYY-MM-DD (İstanbul) */
export function ozet360(v: any, bugun: string): Ozet360 {
  const kartlar = dizi(v?.kartlar).filter((k) => typeof k === 'string') as Kart360[];
  const has = (k: Kart360) => kartlar.includes(k);
  const bas = metin(v?.bas);
  const bit = metin(v?.bit);
  const o = v?.ogrenci || {};
  const dikkat: string[] = [];

  // ---- devam (ders yoklaması)
  let devam: Ozet360['devam'] = null;
  if (has('devam')) {
    const gunler = dizi(v.devam_gun).map((g) => ({ t: metin(g.t).slice(0, 10), n: sayi(g.n), a: sayi(g.a), l: sayi(g.l), x: sayi(g.x) }));
    const izin = new Set(dizi(v.izin).map((i) => metin(i.t).slice(0, 10)));
    const ders = gunler.reduce((s, g) => s + g.n, 0);
    const gelmedi = gunler.reduce((s, g) => s + g.a, 0);
    const gec = gunler.reduce((s, g) => s + g.l, 0);
    const izinliDers = gunler.reduce((s, g) => s + g.x, 0);
    const ozursuzGun = gunler.filter((g) => g.n > 0 && g.a === g.n && !izin.has(g.t)).length; // devamsızlık sınırıyla aynı tanım
    const gMap = new Map(gunler.map((g) => [g.t, g]));
    const son = bit && bit < bugun ? bit : bugun;
    const serit: Array<{ t: string; d: GunDurum }> = [];
    for (let i = 29; i >= 0; i--) {
      const t = gunEkle(son, -i);
      const g = gMap.get(t);
      const d: GunDurum = izin.has(t) ? 'izin' : !g || g.n === 0 ? 'yok' : g.a === g.n ? 'ozursuz' : g.a > 0 || g.l > 0 ? 'eksik' : 'tam';
      serit.push({ t, d });
    }
    const dersler = dizi(v.devam_ders)
      .map((d) => ({ ad: metin(d.d), kisa: dersKisa(metin(d.d)), gelmedi: sayi(d.a), gec: sayi(d.l), toplam: sayi(d.n) }))
      .sort((a, b) => b.gelmedi - a.gelmedi || b.toplam - a.toplam);
    const oran = yuzde(ders - gelmedi, ders);
    devam = { ders, gelmedi, gec, izinliDers, oran, ozursuzGun, izinGun: izin.size, serit, dersler };
    if (oran !== null && oran < ESIK.devam) dikkat.push(`Derse devam %${oran}`);
  }

  // ---- ödev
  let odev: Ozet360['odev'] = null;
  if (has('odev')) {
    const liste = dizi(v.odev).filter((h) => !metin(h.v) || metin(h.v) <= bugun); // ileri tarihli (zamanlanmış) ödev henüz verilmedi
    // Aşama 709 (B13-02, tek durum sözlüğü): Ödev kontrolüyle aynı kural. Öğretmen işareti (cs) önce; yoksa öğrencinin
    // gerçek teslimi (ot; sql/709 kurulu değilse eski yol: st). İzinli oranın paydasında yok.
    const sonuc = (h: any): string => {
      const cs = metin(h.cs);
      if (cs) return cs;
      const teslimEtti = h.ot === undefined ? h.st === 'on_time' || h.st === 'late' : h.ot === true;
      return teslimEtti ? 'yapti' : '';
    };
    const hesapta = liste.filter((h) => sonuc(h) !== 'izinli');
    const teslim = hesapta.filter((h) => sonuc(h) === 'yapti').length;
    const eksik = hesapta.filter((h) => sonuc(h) === 'eksik').length;
    const yapmadi = hesapta.filter((h) => sonuc(h) === 'yapmadi' || sonuc(h) === 'getirmedi').length;
    const gec = liste.filter((h) => h.st === 'late' && sonuc(h) === 'yapti').length;
    const deg = liste.filter((h) => h.deg === true).length;
    const oran = yuzde(teslim, hesapta.length);
    const ISARET: Record<string, [string, string]> = {
      eksik: ['Eksik', 'text-warning-fg'], yapmadi: ['Yapmadı', 'text-danger-fg'], getirmedi: ['Getirmedi', 'text-danger-fg'],
      gelmedi: ['Gelmedi', 'text-muted'], izinli: ['İzinli', 'text-muted'],
    };
    const durum = (h: any): [string, string] => {
      const d = sonuc(h);
      if (ISARET[d]) return ISARET[d];
      if (d === 'yapti') return h.st === 'late' ? ['Geç yaptı', 'text-warning-fg'] : [metin(h.cs) ? 'Yaptı' : 'Teslim', 'text-success-fg'];
      return metin(h.son) && metin(h.son) < bugun ? ['Teslim etmedi', 'text-danger-fg'] : ['Bekliyor', 'text-muted'];
    };
    odev = {
      verilen: liste.length, teslim, eksik, yapmadi, gec, deg, oran,
      son: liste.slice(0, 2).map((h) => { const [d, ton] = durum(h); return { b: metin(h.b) || 'Ödev', d: metin(h.d), son: metin(h.son), durum: d, ton }; }),
    };
    if (oran !== null && liste.length >= 3 && oran < ESIK.odev) dikkat.push(`Ödev yapma %${oran}`);
  }

  // ---- etüt
  let etut: Ozet360['etut'] = null;
  if (has('etut')) {
    const liste = dizi(v.etut);
    const geldi = liste.filter((e) => e.st === 'present' || e.st === 'late').length;
    const gelmedi = liste.filter((e) => e.st === 'absent').length;
    const yaklasan = liste.filter((e) => !e.st && metin(e.t) >= bugun).length;
    const dMap = new Map<string, number>();
    liste.forEach((e) => dMap.set(metin(e.d), (dMap.get(metin(e.d)) || 0) + 1));
    etut = {
      toplam: liste.length, geldi, gelmedi, yaklasan,
      dersler: [...dMap.entries()].sort((a, b) => b[1] - a[1]).map(([ad, n]) => ({ ad, n })),
      son: liste.slice(0, 2).map((e) => {
        const [d, ton] = ETUT_DURUM[e.st] || [metin(e.t) >= bugun ? 'Planlandı' : 'Yoklama yok', 'text-muted'];
        return { d: metin(e.d), k: metin(e.k), t: metin(e.t), durum: d, ton };
      }),
    };
    const dersBazli = new Map<string, number>();
    liste.filter((e) => e.st === 'absent').forEach((e) => dersBazli.set(metin(e.d), (dersBazli.get(metin(e.d)) || 0) + 1));
    const enCok = [...dersBazli.entries()].sort((a, b) => b[1] - a[1])[0];
    if (enCok && enCok[1] >= ESIK.etutGelmedi) dikkat.push(`${enCok[0]} etüdüne ${enCok[1]} kez gelmedi`);
  }

  // ---- haftalık plan
  let plan: Ozet360['plan'] = null;
  if (has('plan')) {
    const haftalar = dizi(v.plan).map((p) => ({ w: metin(p.w), oran: yuzde(sayi(p.y), sayi(p.n)) ?? 0 })).filter((p) => p.w);
    const ortalama = haftalar.length ? Math.round(haftalar.reduce((s, h) => s + h.oran, 0) / haftalar.length) : null;
    const sonHafta = haftalar.length ? haftalar[haftalar.length - 1].oran : null;
    plan = { haftalar: haftalar.slice(-6), ortalama, sonHafta };
    if (sonHafta !== null && haftalar.length >= 2 && sonHafta < ESIK.plan) dikkat.push(`Son hafta plan %${sonHafta}`);
  }

  // ---- soru + kitap
  let soru: Ozet360['soru'] = null;
  if (has('soru')) {
    const s = v.soru || {};
    soru = { toplam: sayi(s.toplam), gun: sayi(s.gun), dersler: dizi(s.dersler).map((d) => ({ ad: metin(d.d), n: sayi(d.n) })).slice(0, 2), kitap: sayi(v.kitap) };
  }

  // ---- deneme
  let deneme: Ozet360['deneme'] = null;
  if (has('deneme')) {
    const liste = dizi(v.deneme).map((d) => ({ ad: metin(d.ad), t: metin(d.t), net: nsayi(d.net), puan: nsayi(d.puan) }));
    const son = liste[liste.length - 1];
    const onceki = liste[liste.length - 2];
    const degisim = son && onceki && son.net !== null && onceki.net !== null ? Math.round((son.net - onceki.net) * 100) / 100 : null;
    deneme = { liste, sonNet: son ? son.net : null, degisim, puan: son ? son.puan : null };
    if (degisim !== null && degisim <= -ESIK.denemeDusus) dikkat.push(`Son denemede net ${String(Math.abs(degisim)).replace('.', ',')} düştü`);
  }

  // ---- notlar
  let not: Ozet360['not'] = null;
  if (has('not')) {
    const liste = dizi(v.not).map((g) => ({ ad: metin(g.d), tur: metin(g.tur), puan: sayi(g.p), max: sayi(g.m) || 100, t: metin(g.t) }));
    const ort = liste.length ? Math.round((liste.reduce((s, g) => s + (g.puan / g.max) * 100, 0) / liste.length) * 10) / 10 : null;
    not = { liste: liste.slice(0, 4), ortalama: ort };
  }

  // ---- oyun
  let oyun: Ozet360['oyun'] = null;
  if (has('oyun') && v.oyun) oyun = { n: sayi(v.oyun.n), oran: yuzde(sayi(v.oyun.dogru), sayi(v.oyun.toplam)) };

  return {
    ogrenci: { id: metin(o.id), ad: metin(o.ad), no: metin(o.no), sinif: metin(o.sinif), sinifOgretmeni: metin(o.sinif_ogretmeni) },
    bas, bit, kartlar, devam, odev, etut, plan, soru, deneme, not, oyun, dikkat,
  };
}

/** Dönem seçimi → [başlangıç, bitiş] (İstanbul günü). Eğitim yılı 1 Eylül'den. */
export type Donem360 = 'hafta' | 'ay' | 'donem' | 'yil';
export function donemAraligi(d: Donem360, bugun: string): [string, string] {
  const [y, m] = bugun.split('-').map(Number);
  const yilBas = m >= 9 ? `${y}-09-01` : `${y - 1}-09-01`;
  if (d === 'hafta') {
    const gun = new Date(`${bugun}T12:00:00Z`).getUTCDay() || 7; // Pzt = 1
    return [gunEkle(bugun, 1 - gun), bugun];
  }
  if (d === 'ay') return [`${bugun.slice(0, 7)}-01`, bugun];
  if (d === 'donem') return [m >= 9 || m === 1 ? yilBas : `${y}-02-01`, bugun]; // 1. dönem Eylül–Ocak, 2. dönem Şubat–Haziran
  return [yilBas, bugun];
}
