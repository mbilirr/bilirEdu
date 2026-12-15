// ============================================================================
// Aşama 430: Haftam — okunan ders planından öğretmen rehberi çıkarır (saf işlevler, kural tabanlı; yapay zekâ yok, öğrenci verisi yok).
// Plan kalıbı ezberlenmez: yalnız okuyucunun (okuyucu.ts) ortak alanları kullanılır; alan yoksa ilgili kutu çizilmez.
// ============================================================================
import type { Ders, DersPlani, Evre, Kaynak, Oneri } from './okuyucu';
import { katla } from './okuyucu';

/** Dersin süresi (evrelerin son dakikası; yoksa 40) */
export const dersSuresi = (d: Ders) => Math.max(40, ...d.evreler.map((e) => e.bit || 0));

/** Sınıfa ilk söz: girişteki ilk soru, yoksa ilk alıntı */
export function ilkSoru(d: Ders): string {
  const ilk = d.evreler[0];
  if (!ilk) return '';
  for (const a of ilk.adimlar) if (a.sor[0]) return a.sor[0];
  for (const a of ilk.adimlar) if (a.alinti[0]) return a.alinti[0];
  return '';
}

/** Kilit kontrol sorusu (ders sonunda herkes cevaplayabilmeli): kapanıştaki çıkış kartı cümlesi, yoksa son soru, yoksa ölçme aracı */
export function kilitSoru(d: Ders): { metin: string; kaynak: 'cikis' | 'soru' | 'olcme'; cevap?: string } | null {
  const son = d.evreler[d.evreler.length - 1];
  if (son) {
    for (const a of son.adimlar) if (a.alinti[0] && /cikis|tamamla|karti/.test(katla(a.metin))) return { metin: a.alinti[0], kaynak: 'cikis', cevap: a.cevap };
    for (const a of [...son.adimlar].reverse()) if (a.sor[0]) return { metin: a.sor[0], kaynak: 'soru', cevap: a.cevap };
  }
  for (const e of [...d.evreler].reverse()) for (const a of [...e.adimlar].reverse()) if (a.sor[0]) return { metin: a.sor[0], kaynak: 'soru', cevap: a.cevap };
  return d.olcme ? { metin: d.olcme, kaynak: 'olcme' } : null;
}

const YANILGI = /yanilg|karistir|sanilma|sanisi|sanir|yanlis anla/;
/** Yanılgılar: "Yanılgı" önerileri + ders sonrası notundaki yanılgı cümlesi (tekrarsız) */
export function yanilgilar(d: Ders): string[] {
  const out = d.oneriler.filter((o) => YANILGI.test(katla(o.tur)) || YANILGI.test(katla(o.metin))).map((o) => o.metin);
  // Aşama 707: geriye bakışsız bölme (Safari 16.4 öncesi); sonuç aynı
  for (const c of (d.sonrasi.ogretmen || '').replace(/([.;])\s+/g, '$1\u0002').split('\u0002')) if (YANILGI.test(katla(c)) && !out.includes(c)) out.push(c.trim());
  return out;
}

/** Öneriler yanılgı dışındakiler (zaman, B planı, hazırlık…) */
export const digerOneriler = (d: Ders): Oneri[] => d.oneriler.filter((o) => !(YANILGI.test(katla(o.tur))));

/** Ders kitabı sayfaları: adımlardaki sayfa + "kitap" satırındaki sayılar */
export function kitapSayfalari(d: Ders): number[] {
  const s = new Set<number>();
  for (const e of d.evreler) for (const a of e.adimlar) for (const p of a.sayfa) s.add(Number(p));
  const m = (d.kitap || '').match(/\b\d{1,3}\b/g) || [];
  if (/sayfa|s\./i.test(d.kitap || '')) for (const p of m) if (Number(p) > 6) s.add(Number(p)); // sınıf düzeyi (6.) sayılmaz
  return [...s].filter((n) => n > 0 && n < 500).sort((a, b) => a - b);
}
export const sayfaYazi = (p: number[]) => {
  if (!p.length) return '';
  const parca: string[] = [];
  let bas = p[0], onceki = p[0];
  for (const n of [...p.slice(1), NaN]) {
    if (n === onceki + 1) { onceki = n; continue; }
    parca.push(bas === onceki ? `${bas}` : `${bas}–${onceki}`);
    bas = onceki = n;
  }
  return parca.join(', ');
};

/** Destekleme / zenginleştirme (hangi evrede yazılmışsa) */
export function destekZengin(d: Ders): { destek: string; zengin: string; evre: string } {
  for (const e of d.evreler) if (e.destekleme || e.zenginlestirme) return { destek: e.destekleme, zengin: e.zenginlestirme, evre: e.ad };
  return { destek: '', zengin: '', evre: '' };
}

/** Dersin kaynakları + (yoksa) dersin ait olduğu çıktının plan düzeyindeki kaynakları */
export function dersKaynaklari(p: DersPlani, d: Ders): Kaynak[] {
  const ayni = new Set<string>();
  return [...d.kaynaklar, ...p.kaynaklar].filter((k) => (ayni.has(k.url) ? false : (ayni.add(k.url), true)));
}

/** Ders hangi öğrenme çıktısına ait: bileşen kodundan (FB.6.2.3.a), yoksa ders sayısı sırasından */
export function dersinCiktisi(p: DersPlani, d: Ders): string {
  for (const b of d.bilesenler) {
    const c = p.ciktilar.find((x) => b.startsWith(x.kod));
    if (c) return c.kod;
  }
  let say = 0;
  for (const c of p.ciktilar) {
    say += c.dersSayisi || 0;
    if (d.no <= say) return c.kod;
  }
  return p.ciktilar[0]?.kod || '';
}

/** Adım listesi (derste modu): her evrenin adımları sırayla, evre bilgisiyle */
export function adimDizisi(d: Ders) {
  const out: Array<{ evre: Evre; i: number; n: number; adim: Evre['adimlar'][number] }> = [];
  for (const e of d.evreler) e.adimlar.forEach((a, i) => out.push({ evre: e, i, n: e.adimlar.length, adim: a }));
  return out;
}

/** Hazırlık listesi: ders öncesi öğretmen cümleleri + materyaller (tekrarsız) */
export function hazirlik(d: Ders): string[] {
  // "83. sayfadaki" gibi sayıdan sonraki nokta cümle sonu sayılmaz
  // Aşama 707: geriye bakışsız bölme (Safari 16.4 öncesi); sonuç aynı
  return (d.oncesi.ogretmen || '').replace(/([^\d\s]\.)\s+(?=[A-ZÇĞİÖŞÜ0-9])|;\s+/g, (_, n) => (n ? n + '\u0002' : '\u0002')).split('\u0002').map((x) => x.trim()).filter(Boolean).map((x) => x.charAt(0).toLocaleUpperCase('tr-TR') + x.slice(1));
}

/** Aşama 432: şubenin konuyla ilgili deneme ortalamasına göre tek öneri (eşikler karnelerle aynı: 50 / 70) */
export function subeOnerisi(ort: number | null, d: Ders): { ton: 'danger' | 'warning' | 'success' | 'info'; baslik: string; metin: string } {
  const dz = destekZengin(d);
  if (ort == null) return { ton: 'info', baslik: 'Deneme verisi yok', metin: 'Bu şubede ilgili kazanımlardan deneme sonucu yok.' };
  if (ort < 50) return { ton: 'danger', baslik: 'Daha dikkatli anlatın', metin: dz.destek || 'İşlenişte örneği birlikte çözün, sonra bağımsız çalıştırın.' };
  if (ort < 70) return { ton: 'warning', baslik: 'Girişte dokunuş', metin: d.onkosul ? `Girişte 5 dk ön koşulu hatırlatın: ${d.onkosul}` : 'Girişte 5 dk önceki konuyu hatırlatın.' };
  return { ton: 'success', baslik: 'Zenginleştirin', metin: dz.zengin || 'Hızlı bitirenlere bir üst düzey soru verin.' };
}

/** Öğrenme çıktısının kısa adı: "Eşeyli ve eşeysiz üremeyi karşılaştırabilme" → "Eşeyli ve eşeysiz üreme" */
export function ciktiKisaAd(ad: string): string {
  let t = (ad || '').trim().replace(/\s+\S+(abilme|ebilme|ma|me)$/i, '');
  // "… açıklayarak", "… inceleyerek" gibi zarf-fiiller ve "kavramlarını" sona kalırsa düşer
  for (let i = 0; i < 3; i++) t = t.replace(/\s+\S+(arak|erek)$/i, '').replace(/\s+kavram(lar)?[ıi]n[ıi]$/i, '').replace(/\s+ile ilgili$/i, '');
  t = t.replace(/(\S{3,})(y[ıiuü]|n[ıiuü])$/i, '$1');
  return t || ad;
}

/** Adım metni: kutuda ayrıca gösterilen soru metnin içinde tekrar edilmez ("…" ile kısalır) */
export function adimMetni(a: { metin: string; sor: string[] }): string {
  let m = a.metin;
  for (const s of a.sor) m = m.replace(new RegExp(`[“"]\\s*${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[”"]`), '“…”');
  // yalnız sorudan ibaret adım: "“…” diye sorun." yerine sade yönerge
  if (a.sor.length && m.replace(/“…”/g, '').replace(/[^\p{L}]+/gu, ' ').trim().split(' ').length <= 3) return 'Sınıfa sorun:';
  return m;
}

/**
 * Aşama 480: Tahta yazısının punto kademesi (0 küçük, 1 orta, 2 büyük). Seçilen kademe, metin uzunsa bir kademe düşer
 * (tahtaya sığsın); en küçük kademenin altına inmez.
 */
export function tahtaPuntosu(uzunluk: number, secilen: number): number {
  const s = Math.min(2, Math.max(0, Math.round(secilen)));
  const kisalt = uzunluk > 220 ? 2 : uzunluk > 120 ? 1 : 0;
  return Math.max(0, s - kisalt);
}

/** Aşama 484: öğrencinin göreceği özet. YALNIZ şunlar çıkar: dersin adı, hedefi, kitap sayfası, öğrenci hazırlığı, kilit soru (cevapsız).
 *  Öğretmen önerisi, yanılgı, not, destek/zenginleştirme, beklenen cevap, sınıf verisi ASLA girmez. */
export interface OgrenciDers { no: number; ad: string; hedef: string; kitap: string; hazirlik: string; kilit: string }
export interface OgrenciOzeti { tema: string; dersler: OgrenciDers[] }
const kes = (x: string | undefined, n: number) => (x || '').replace(/\s+/g, ' ').trim().slice(0, n);
export function ogrenciOzeti(plan: DersPlani): OgrenciOzeti {
  return {
    tema: kes(plan.genel?.tema, 120),
    dersler: plan.dersler.slice(0, 40).map((d) => {
      const sf = kitapSayfalari(d);
      return {
        no: d.no,
        ad: kes(d.ad, 160),
        hedef: kes(d.hedef, 300),
        kitap: sf.length ? `s. ${sayfaYazi(sf)}` : '',
        hazirlik: kes(d.oncesi.ogrenci, 300),
        kilit: kes(kilitSoru(d)?.metin, 220),
      };
    }),
  };
}
