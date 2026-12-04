// ============================================================================
// Aşama 442: VELİ BİLGİLENDİRME KARNESİ — tek sayfa, sabit yerleşim (A4 dikey)
// Veliye verilir: canlı ama sade. Öğrencinin adıyla, kısa cümleler; puanın yanında ders ders durum, güçlü yönler,
// birlikte çalışılacak konular (kanıt sayısıyla) ve evde yapılabilecekler. Teknik tablo yok.
// Renkler kurum logosundan (yoksa lacivert / indigo). Her yazı kendi kutusuna sığdırılır (taşma ve üst üste binme yok).
// Veri: veliKurumKarne.ts (veliKarneData) · blok: karneModel.ts veliKarneBlocks → karnePdf.ts 'veliSayfa'.
// ============================================================================
import type { jsPDF } from 'jspdf';
import type { KurumBrand } from '../kurumBrand';
import type { KurumRenk } from '../kurumRenk';
import type { VeliKarneData } from './veliKurumKarne';

type RGB = [number, number, number];
export interface VeliSayfaData {
  d: VeliKarneData;
  studentName: string;
  className: string;
  note: string;
  teacherName: string;
  /** "Aldığı etütler" (yoksa bölüm çıkmaz) */
  etut: { cumle: string; satirlar: Array<{ sol: string; sag: string; ton: 'ok' | 'bad' | 'muted' }> } | null;
  ipuclari: string[];
  denemeAdlari: string[]; // grafik etiketleri (trend sırasıyla)
  /** Aşama 502: seçilen denemelerden öğrencinin katılmadıkları (sayfanın sonunda not; yoksa çıkmaz) */
  katilmadi?: string;
}

const FG: RGB = [15, 23, 42];
const FG2: RGB = [51, 65, 85];
const MUTED: RGB = [100, 116, 139];
const SOFT: RGB = [148, 163, 184];
const LINE: RGB = [226, 232, 240];
const BG: RGB = [248, 250, 252];
const OK: RGB = [5, 150, 105];
const OK_SOFT: RGB = [236, 253, 245];
const WARN: RGB = [217, 119, 6];
const WARN_SOFT: RGB = [255, 247, 237];
const BAD: RGB = [220, 38, 38];

const mix = (c: RGB, w: number): RGB => [Math.round(c[0] + (255 - c[0]) * w), Math.round(c[1] + (255 - c[1]) * w), Math.round(c[2] + (255 - c[2]) * w)];
const fmt = (n: number | null | undefined, dec = 2) =>
  n === null || n === undefined || !Number.isFinite(n) ? '-' : n.toLocaleString('tr-TR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const dateTr = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};
const ilkAd = (ad: string) => {
  const k = (ad || '').trim().split(/\s+/);
  return k.length > 2 ? k.slice(0, 2).join(' ') : k[0] || ad;
};
const buyukHarf = (s: string) => s.toLocaleUpperCase('tr-TR');
const basHarf = (s: string) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1).toLocaleLowerCase('tr-TR');
const adGuzel = (ad: string) =>
  (ad || '')
    .split(/\s+/)
    .filter(Boolean)
    .map(basHarf)
    .join(' ');

export function drawVeliSayfa(doc: jsPDF, F: string, t: (s: unknown) => string, v: VeliSayfaData, brand: KurumBrand, footer: string, kRenk: KurumRenk | null = null): void {
  const d = v.d;
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 10;
  const CW = W - 2 * M;
  const KOYU: RGB = kRenk ? kRenk.koyu : [30, 41, 99];
  const VURGU: RGB = kRenk ? kRenk.vurgu : [79, 70, 229];
  const VURGU2: RGB = kRenk ? kRenk.vurgu2 : [14, 165, 233];
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const draw = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
  const ink = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const font = (size: number, bold = false) => {
    doc.setFont(F, bold ? 'bold' : 'normal');
    doc.setFontSize(size);
  };
  const w = (s: string) => doc.getTextWidth(t(s));
  /** Sığmayan yazı "…" ile kısalır (yazı tipi önceden seçilmeli) */
  const fit = (s: string, maxW: number) => {
    const x = t(s);
    if (doc.getTextWidth(x) <= maxW) return x;
    let lo = 0;
    let hi = x.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (doc.getTextWidth(`${x.slice(0, mid)}…`) <= maxW) lo = mid;
      else hi = mid - 1;
    }
    return `${x.slice(0, lo).trimEnd()}…`;
  };
  /** En çok n satır; son satır gerekirse "…" ile kısalır */
  const satirlar = (s: string, maxW: number, n: number): string[] => {
    const l = doc.splitTextToSize(t(s), maxW) as string[];
    if (l.length <= n) return l;
    const k = l.slice(0, n);
    k[n - 1] = fit(`${k[n - 1]} ${l.slice(n).join(' ')}`, maxW);
    return k;
  };
  const kart = (x: number, y: number, ww: number, hh: number, bg: RGB = [255, 255, 255], cizgi: RGB = LINE) => {
    fill(bg);
    draw(cizgi);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, ww, hh, 3, 3, 'FD');
  };
  const baslik = (s: string, x: number, y: number, renk: RGB, nokta?: RGB) => {
    if (nokta) {
      fill(nokta);
      doc.circle(x + 1.2, y - 1.1, 1.2, 'F');
      x += 3.6;
    }
    font(9.2, true);
    ink(renk);
    doc.text(t(s), x, y);
  };

  // ================================================================== 1. Başlık bandı
  let y = M;
  const bandH = 38;
  fill(KOYU);
  doc.roundedRect(M, y, CW, bandH, 4, 4, 'F');
  // canlı ama sakin: bandın altında kurum renklerinde ince iki renkli şerit
  fill(VURGU);
  doc.rect(M + 4, y + bandH - 1.6, (CW - 8) / 2, 1.6, 'F');
  fill(VURGU2);
  doc.rect(M + 4 + (CW - 8) / 2, y + bandH - 1.6, (CW - 8) / 2, 1.6, 'F');
  // logo + kurum
  let lx = M + 6;
  if (brand.logo) {
    try {
      const pr = doc.getImageProperties(brand.logo);
      const r = pr && pr.height ? pr.width / pr.height : 1;
      const s = 11;
      const lw = r >= 1 ? s : s * r;
      const lh = r >= 1 ? s / r : s;
      fill([255, 255, 255]);
      doc.roundedRect(lx - 1.2, y + 5.3, 13.4, 13.4, 2.5, 2.5, 'F');
      doc.addImage(brand.logo, brand.logo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', lx + (s - lw) / 2, y + 6.5 + (s - lh) / 2, lw, lh, 'veli-logo', 'FAST');
      lx += 16;
    } catch {
      /* logo çizilemezse yalnız ad */
    }
  }
  font(7, true);
  ink(mix(KOYU, 0.75));
  doc.text(fit(buyukHarf(brand.name || 'Okulumuz'), 92), lx, y + 9.6);
  font(7.4);
  ink([255, 255, 255]);
  doc.text(t('Veli Bilgilendirme Karnesi'), lx, y + 14.6);
  // öğrenci adı
  font(19, true);
  ink([255, 255, 255]);
  doc.text(fit(adGuzel(v.studentName), 112), M + 6, y + 26.5);
  // çipler: sınıf · deneme · tarih
  font(6.6, true);
  let cx = M + 6;
  for (const c of [v.className, d.lastExam.name, dateTr(d.lastExam.examDate)].filter(Boolean)) {
    const lab = fit(c, 52);
    const cw = doc.getTextWidth(lab) + 5;
    if (cx + cw > M + 128) break;
    fill(mix(KOYU, 0.2));
    doc.roundedRect(cx, y + 29.6, cw, 5, 2.5, 2.5, 'F');
    ink([255, 255, 255]);
    doc.text(lab, cx + 2.5, y + 33.1);
    cx += cw + 1.6;
  }
  // puan dairesi
  const pcx = M + CW - 30;
  const pcy = y + bandH / 2;
  fill([255, 255, 255]);
  doc.circle(pcx, pcy, 14.5, 'F');
  draw(VURGU);
  doc.setLineWidth(1.1);
  doc.circle(pcx, pcy, 12.6, 'S');
  font(5.8, true);
  ink(MUTED);
  doc.text(t('SON PUAN'), pcx, pcy - 4.6, { align: 'center' });
  font(14.5, true);
  ink(FG);
  doc.text(t(fmt(d.last.score)), pcx, pcy + 1.6, { align: 'center' });
  font(6);
  ink(MUTED);
  doc.text('/ 500', pcx, pcy + 5.6, { align: 'center' });
  // değişim hapı
  if (d.change !== null && Math.abs(d.change) >= 0.5) {
    const up = d.change > 0;
    const lab = t(`${up ? '+' : '-'}${fmt(Math.abs(d.change))} önceki denemeye göre`);
    font(5.8, true);
    const pw = doc.getTextWidth(lab) + 5;
    fill(up ? OK : BAD);
    doc.roundedRect(pcx - 15.5 - pw - 2, pcy - 2.6, pw, 5.2, 2.6, 2.6, 'F');
    ink([255, 255, 255]);
    doc.text(lab, pcx - 15.5 - pw - 2 + 2.5, pcy + 1.1);
  }
  y += bandH + 4;

  // ================================================================== 2. Dört sayı kutusu
  const tiles: Array<{ l: string; v: string; s: string; c: RGB }> = [];
  tiles.push({ l: 'Sınıf sırası', v: d.rank ? `${d.rank.cls} / ${d.rank.clsCount}` : '-', s: v.className ? `${v.className} sınıfında` : 'sınıfında', c: VURGU });
  tiles.push({ l: 'Okul sırası', v: d.rank ? `${d.rank.overall} / ${d.rank.overallCount}` : '-', s: 'bu denemeye girenler arasında', c: VURGU2 });
  if (d.lgs) tiles.push({ l: `LGS ${d.lgs.year} dilimi`, v: d.lgs.text, s: 'Türkiye geneli, tahmini', c: [124, 58, 237] });
  else tiles.push({ l: 'Toplam net', v: fmt(d.last.totalNet), s: 'son denemede', c: [124, 58, 237] });
  tiles.push({ l: d.exams.length > 1 ? `${d.exams.length} deneme ortalaması` : 'Sınıf ortalaması', v: fmt(d.exams.length > 1 ? d.avgScore : d.clsAvg), s: 'puan', c: [13, 148, 136] });
  const tg = 3;
  const tw = (CW - tg * 3) / 4;
  const th = 17;
  tiles.forEach((k, i) => {
    const x = M + i * (tw + tg);
    kart(x, y, tw, th);
    fill(k.c);
    doc.roundedRect(x + 3, y + 3, 1.3, th - 6, 0.6, 0.6, 'F');
    font(5.8, true);
    ink(MUTED);
    doc.text(fit(buyukHarf(k.l), tw - 9), x + 6.5, y + 5.6);
    font(12.5, true);
    ink(FG);
    doc.text(fit(k.v, tw - 9), x + 6.5, y + 11.6);
    font(5.8);
    ink(MUTED);
    doc.text(fit(k.s, tw - 9), x + 6.5, y + 14.9);
  });
  y += th + 4;

  // ================================================================== 3. Kısaca (öğrencinin adıyla)
  const ad = adGuzel(ilkAd(v.studentName));
  const cumle: string[] = [];
  const lastScore = typeof d.last.score === 'number' ? d.last.score : null;
  cumle.push(
    `${ad}, ${d.lastExam.name} denemesinden ${lastScore !== null ? `${fmt(lastScore)} puan aldı` : 'sonuç aldı'}${d.rank ? ` ve sınıfında ${d.rank.clsCount} öğrenci arasında ${d.rank.cls}. oldu` : ''}.`
  );
  if (d.change !== null && Math.abs(d.change) >= 0.5) cumle.push(`Bir önceki denemeye göre puanı ${fmt(Math.abs(d.change))} ${d.change > 0 ? 'yükseldi' : 'düştü'}.`);
  if (d.clsAvg !== null || d.kurumAvg !== null) cumle.push(`Bu denemede sınıf ortalaması ${fmt(d.clsAvg)}, okul ortalaması ${fmt(d.kurumAvg)} puan.`);
  if (d.target !== null && lastScore !== null) cumle.push(lastScore >= d.target ? `Hedef puanı (${fmt(d.target)}) aşıldı.` : `Hedef puana (${fmt(d.target)}) ${fmt(d.target - lastScore)} puan kaldı.`);
  font(8.2); // satırlar çizilecek boyutla bölünür
  const ozet = satirlar(cumle.join(' '), CW - 12, 3);
  const ozH = 8 + ozet.length * 4.1;
  kart(M, y, CW, ozH, mix(VURGU, 0.94), mix(VURGU, 0.8));
  baslik('Kısaca', M + 5, y + 6, KOYU);
  font(8.2);
  ink(FG2);
  doc.text(ozet, M + 5, y + 11.2);
  y += ozH + 4;

  // ================================================================== 4. Puan gelişimi (sol) + Dersler (sağ)
  const R = 58;
  const gw = CW * 0.56;
  const dw = CW - gw - 4;
  kart(M, y, gw, R);
  baslik(`Son ${d.trend.length} denemedeki puanı`, M + 5, y + 6.5, FG);
  // lejant
  font(5.8);
  const lgx = M + gw - 5;
  ink(MUTED);
  doc.text(t('sınıf ort.'), lgx, y + 6.4, { align: 'right' });
  const sw1 = w('sınıf ort.');
  draw(SOFT);
  doc.setLineWidth(0.5);
  doc.setLineDashPattern([0.9, 0.7], 0);
  doc.line(lgx - sw1 - 6, y + 5.4, lgx - sw1 - 1.5, y + 5.4);
  doc.setLineDashPattern([], 0);
  doc.text(t('puanı'), lgx - sw1 - 8, y + 6.4, { align: 'right' });
  const sw2 = w('puanı');
  draw(VURGU);
  doc.setLineWidth(0.9);
  doc.line(lgx - sw1 - sw2 - 13.5, y + 5.4, lgx - sw1 - sw2 - 9, y + 5.4);
  const n = d.trend.length;
  const sc = d.trend.map((x) => x.score);
  const ca = d.trend.map((x) => x.clsAvg);
  const tum = [...sc, ...ca, ...(d.target !== null ? [d.target] : [])].filter((x): x is number => typeof x === 'number');
  if (n >= 2 && tum.length) {
    let lo = Math.floor((Math.min(...tum) - 10) / 25) * 25;
    let hi = Math.ceil((Math.max(...tum) + 10) / 25) * 25;
    if (hi - lo < 50) hi = lo + 50;
    lo = Math.max(100, lo);
    hi = Math.min(500, hi);
    const L = M + 13;
    const Rr = M + gw - 8;
    const Tp = y + 12;
    const Bt = y + R - 13;
    const X = (i: number) => L + ((Rr - L) * i) / (n - 1);
    const Y = (val: number) => Bt - ((val - lo) / (hi - lo)) * (Bt - Tp);
    const step = hi - lo <= 125 ? 25 : hi - lo <= 250 ? 50 : 100;
    font(5.6);
    for (let g = Math.ceil(lo / step) * step; g <= hi + 0.01; g += step) {
      draw([238, 242, 247]);
      doc.setLineWidth(0.2);
      doc.line(L, Y(g), Rr, Y(g));
      ink(SOFT);
      doc.text(String(g), L - 2, Y(g) + 0.9, { align: 'right' });
    }
    // alan
    const pts = sc.map((val, i) => (val === null ? null : ([X(i), Y(val)] as [number, number]))).filter((p): p is [number, number] => !!p);
    if (pts.length >= 2) {
      fill(mix(VURGU, 0.88));
      const rel: number[][] = [];
      let px = pts[0][0];
      let py = Bt;
      for (const p of [...pts, [pts[pts.length - 1][0], Bt] as [number, number]]) {
        rel.push([p[0] - px, p[1] - py]);
        px = p[0];
        py = p[1];
      }
      doc.lines(rel, pts[0][0], Bt, [1, 1], 'F', true);
    }
    // sınıf ortalaması
    draw(SOFT);
    doc.setLineWidth(0.5);
    doc.setLineDashPattern([0.9, 0.7], 0);
    for (let i = 1; i < n; i++) if (ca[i - 1] !== null && ca[i] !== null) doc.line(X(i - 1), Y(ca[i - 1]!), X(i), Y(ca[i]!));
    doc.setLineDashPattern([], 0);
    // öğrenci
    draw(VURGU);
    doc.setLineWidth(1);
    for (let i = 1; i < n; i++) if (sc[i - 1] !== null && sc[i] !== null) doc.line(X(i - 1), Y(sc[i - 1]!), X(i), Y(sc[i]!));
    font(6, true);
    sc.forEach((val, i) => {
      if (val === null) return;
      fill([255, 255, 255]);
      draw(VURGU);
      doc.setLineWidth(0.6);
      doc.circle(X(i), Y(val), 1.1, 'FD');
      const lab = t(fmt(val, 1));
      const lw = doc.getTextWidth(lab);
      const altta = ca[i] !== null && val < (ca[i] as number);
      const lx2 = Math.min(Math.max(X(i), L + lw / 2 + 0.8), M + gw - 2.5 - lw / 2);
      ink(KOYU);
      doc.text(lab, lx2, altta ? Y(val) + 3.9 : Y(val) - 2.2, { align: 'center' });
    });
    // deneme adları (iki satıra kadar, kartın içinde)
    font(5.4, true);
    const aralik = (Rr - L) / Math.max(1, n - 1);
    d.trend.forEach((tr, i) => {
      const l = satirlar(v.denemeAdlari[i] || tr.exam.name, Math.min(aralik - 1.5, 28), 2);
      const lw = Math.max(...l.map((x) => doc.getTextWidth(x)));
      const ax = Math.min(Math.max(X(i), M + 2.5 + lw / 2), M + gw - 2.5 - lw / 2);
      ink(i === n - 1 ? KOYU : MUTED);
      doc.text(l, ax, Bt + 4.2, { align: 'center' });
    });
  } else {
    font(7.5);
    ink(MUTED);
    doc.text(t('Gelişim grafiği için en az 2 deneme gerekir.'), M + gw / 2, y + R / 2, { align: 'center' });
  }
  // dersler
  const dx = M + gw + 4;
  kart(dx, y, dw, R);
  baslik('Derslere göre son deneme', dx + 5, y + 6.5, FG);
  font(5.6);
  ink(MUTED);
  doc.text(t('net / soru · çizgi: sınıf ort.'), dx + dw - 4, y + 6.4, { align: 'right' });
  const ds = d.dersler.slice(0, 6);
  const rowH = Math.min(7.6, (R - 13) / Math.max(1, ds.length));
  ds.forEach((x, i) => {
    const ry = y + 12 + i * rowH;
    font(6.8, true);
    ink(x.color);
    doc.text(fit(x.ad, 22), dx + 5, ry + 2.6);
    font(6.6, true);
    ink(FG);
    const val = t(`${fmt(x.net)} / ${x.soru}`);
    doc.text(val, dx + dw - 4.5, ry + 2.6, { align: 'right' });
    const bx = dx + 5;
    const bw = dw - 9.5;
    const by = ry + 3.8;
    fill(mix(x.color, 0.86));
    doc.roundedRect(bx, by, bw, 1.9, 0.95, 0.95, 'F');
    const oran = Math.max(0, Math.min(1, x.net / Math.max(1, x.soru)));
    if (oran > 0) {
      fill(x.color);
      doc.roundedRect(bx, by, Math.max(1.9, bw * oran), 1.9, 0.95, 0.95, 'F');
    }
    if (x.sinifNet !== null) {
      const so = Math.max(0, Math.min(1, x.sinifNet / Math.max(1, x.soru)));
      draw(FG);
      doc.setLineWidth(0.45);
      doc.line(bx + bw * so, by - 0.7, bx + bw * so, by + 2.6);
    }
  });
  if (!ds.length) {
    font(7);
    ink(MUTED);
    doc.text(t('Ders sonucu yok.'), dx + dw / 2, y + R / 2, { align: 'center' });
  }
  y += R + 4;

  // ================================================================== 5. Güçlü yönleri | Birlikte çalışalım
  const kw = (CW - 4) / 2;
  // Aşama 442: konu adı iki satıra kadar (Türkçede kazanımın kendisi yazılır, uzun olabilir)
  // Aşama 443: satırlar BİR KEZ, çizilecek yazı boyutuyla bölünür ve saklanır (eskiden yükseklik o an seçili küçük
  // yazıyla yeniden ölçülüyor, iki satırlık addan sonraki konu yukarı kayıp üst üste biniyordu)
  const SATIR = 3.3;
  font(7.6, true);
  const adlar = new Map<(typeof d.strong)[number], string[]>();
  for (const k of [...d.strong, ...d.improve]) adlar.set(k, satirlar(k.name, kw - 24, 2));
  const ogeH1 = (k: (typeof d.strong)[number]) => 8.4 + (adlar.get(k)?.length || 1) * SATIR;
  const sutunH = (l: typeof d.strong) => l.reduce((a, k) => a + ogeH1(k), 0);
  const kh = 12 + Math.max(10, sutunH(d.strong), sutunH(d.improve));
  const konuKart = (x: number, tit: string, renk: RGB, soft: RGB, list: typeof d.strong, bos: string) => {
    kart(x, y, kw, kh, soft, mix(renk, 0.7));
    baslik(tit, x + 5, y + 6.6, renk, renk);
    if (!list.length) {
      font(7.2);
      ink(FG2);
      doc.text(satirlar(bos, kw - 10, 2), x + 5, y + 13);
      return;
    }
    let oy = y + 12.5;
    list.forEach((k) => {
      font(5.8, true);
      ink(MUTED);
      const dersAd = buyukHarf(k.subject.key === 'sos' && !/sosyal/i.test(k.subject.name) ? 'İnkılap Tarihi' : k.subject.name);
      doc.text(fit(dersAd, kw - 26), x + 5, oy);
      // başarı rozeti
      const rz = t(`%${k.rate}`);
      font(6.4, true);
      const rw = doc.getTextWidth(rz) + 4;
      fill(renk);
      doc.roundedRect(x + kw - 5 - rw, oy - 3, rw, 4.4, 2.2, 2.2, 'F');
      ink([255, 255, 255]);
      doc.text(rz, x + kw - 5 - rw / 2, oy + 0.2, { align: 'center' });
      font(7.6, true);
      ink(FG);
      const al = adlar.get(k) || [k.name];
      doc.text(al, x + 5, oy + 3.6, { lineHeightFactor: SATIR / (7.6 * 0.3528) });
      font(6.2);
      ink(FG2);
      doc.text(fit(k.hint, kw - 10), x + 5, oy + 3.6 + al.length * SATIR);
      oy += ogeH1(k);
    });
  };
  konuKart(M, 'Güçlü yönleri', OK, OK_SOFT, d.strong, 'Henüz %70 üzerinde başarılı olduğu bir konu yok; düzenli çalışmayla bu bölüm dolacak.');
  konuKart(M + kw + 4, 'Birlikte çalışalım', WARN, WARN_SOFT, d.improve, 'Belirgin bir eksik konu görünmüyor. Düzenli tekrar ve deneme çözümüyle devam.');
  y += kh + 4;

  // ================================================================== 6. Etütler (varsa)
  if (v.etut) {
    const sat = v.etut.satirlar.slice(-4);
    font(7);
    const cl = satirlar(v.etut.cumle, CW - 10, 2);
    const eh = 13.5 + cl.length * 3.7 + sat.length * 4; // Aşama 443: son satır kutunun çizgisine değmesin
    kart(M, y, CW, eh);
    baslik('Aldığı etütler', M + 5, y + 6.2, KOYU, VURGU2);
    font(7);
    ink(FG2);
    doc.text(cl, M + 5, y + 10.8);
    let ey = y + 11 + cl.length * 3.7;
    for (const s of sat) {
      font(6.6);
      ink(FG2);
      doc.text(fit(s.sol, CW - 50), M + 5, ey + 2.6);
      font(6.6, true);
      ink(s.ton === 'ok' ? OK : s.ton === 'bad' ? BAD : MUTED);
      doc.text(t(s.sag), M + CW - 5, ey + 2.6, { align: 'right' });
      ey += 4;
    }
    y += eh + 4;
  }

  // ================================================================== 7. Öğretmenin notu + Evde destek (yan yana)
  // Aşama 502: katılmadığı denemeler notu sayfanın sonunda; yeri not kutularından ayrılır (sayfa taşmaz)
  font(6.6);
  const kl = v.katilmadi?.trim() ? satirlar(v.katilmadi.trim(), CW - 13, 2) : [];
  const katH = kl.length ? 4.6 + kl.length * 3.2 : 0;
  const kalan = H - 14 - y - (katH ? katH + 3 : 0);
  const nh = Math.max(26, Math.min(62, kalan)); // sayfanın kalanını doldurur (elle yazılacak satırlar artar)
  const nw = CW * 0.5 - 2;
  kart(M, y, nw, nh);
  baslik(`Öğretmenin notu${v.teacherName ? ` · ${adGuzel(v.teacherName)}` : ''}`, M + 5, y + 6.4, KOYU);
  const not = v.note.trim();
  if (not) {
    font(7.4);
    ink(FG2);
    doc.text(satirlar(not, nw - 10, Math.floor((nh - 11) / 3.6)), M + 5, y + 11.6);
  } else {
    draw(LINE);
    doc.setLineWidth(0.3);
    for (let ly = y + 15; ly < y + nh - 3; ly += 6.5) doc.line(M + 5, ly, M + nw - 5, ly);
  }
  const ex = M + nw + 4;
  const ew = CW - nw - 4;
  kart(ex, y, ew, nh, mix(VURGU2, 0.93), mix(VURGU2, 0.75));
  baslik('Evde nasıl destek olabilirsiniz?', ex + 5, y + 6.4, KOYU);
  let iy = y + 11.4;
  for (const ip of v.ipuclari.slice(0, 4)) {
    font(6.9);
    const l = satirlar(ip, ew - 13, 2);
    if (iy + l.length * 3.4 > y + nh - 1.5) break;
    fill(VURGU2);
    doc.circle(ex + 6.2, iy - 1, 0.9, 'F');
    font(6.9);
    ink(FG2);
    doc.text(l, ex + 8.8, iy);
    iy += l.length * 3.4 + 1.3;
  }
  if (kl.length) {
    const ky = y + nh + 3;
    kart(M, ky, CW, katH, WARN_SOFT, mix(WARN, 0.7));
    fill(WARN);
    doc.circle(M + 4.4, ky + 3.4, 0.8, 'F');
    font(6.6);
    ink(FG2);
    doc.text(kl, M + 7, ky + 4.2, { lineHeightFactor: 3.2 / (6.6 * 0.3528) });
  }

  // ================================================================== Alt bilgi
  font(5.8);
  ink(SOFT);
  doc.text(fit(`${footer}${d.lgs ? ' · LGS dilimi geçmiş yıl sonuçlarına göre tahminidir.' : ''}`, CW - 30), M, H - 7);
  doc.text(t('Bu karne yalnız öğrencinin velisi içindir.'), M + CW, H - 7, { align: 'right' });
}
