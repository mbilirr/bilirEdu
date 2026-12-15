// ============================================================================
// Aşama 430: Haftam
// HAFTALIK DERS PLANI OKUYUCUSU (Haftam taslağı · 430 için)
// Zümrenin / öğretmenin .docx ders planını okur. SABİT ŞABLONA BAĞLI DEĞİLDİR: belgeyi sırayla dolaşır ve
// kalıpları tanır — "Ders N" başlıkları, "0–7 dk GİRİŞ" gibi dakika aralıkları, "Etiket: değer" satırları
// (eş anlamlı etiketler sözlükte), "ÖĞRETMEN / ÖĞRENCİ AKSİYONLARI" bölümleri, iki sütunlu bilgi tabloları,
// link tabloları ve "ÖĞRETMENE ÖNERİLER" kutuları. Tanınmayan HİÇBİR satır atılmaz: "diger" olarak saklanır ve
// ekranda "Diğer notlar" olarak gösterilir; yükleme penceresi ne okunduğunu özetler (öğretmen onaylar).
// Yapay zekâ kullanılmaz; dosya tarayıcıda okunur, dışarı gönderilmez.
// ============================================================================

export type Blok = { tur: 'p'; metin: string } | { tur: 'tablo'; satirlar: string[][] };

export interface Kaynak {
  tur: 'video' | 'gorsel' | 'oyun' | 'quiz' | 'calisma' | 'etkinlik' | 'kitap' | 'foy' | 'link';
  ad: string;
  aciklama: string;
  url: string;
}
export interface Oneri {
  tur: string; // Zaman, Yanılgı, B planı, Hazırlık, Güvenlik, Somutlaştırma…
  metin: string;
}
export interface Adim {
  metin: string; // öğretmenin yapacağı iş (tek cümle)
  sor: string[]; // sınıfa sorulacak soru (tırnak içi, soru işaretli)
  alinti: string[]; // tırnak içindeki diğer ifadeler (tamamlanacak cümle, tablo başlığı, söylenecek söz)
  tahta: string[]; // tahtaya yazılacak
  sayfa: string[]; // ders kitabı sayfası
  gruplama: boolean;
  /** Aşama 482: sorunun beklenen cevabı ("Beklenen cevap: …"); yoksa alan yok (eski planlarda da yoktur) */
  cevap?: string;
}
export interface Evre {
  bas: number | null;
  bit: number | null;
  ad: string; // GİRİŞ / İŞLENİŞ / KAPANIŞ …
  baslik: string;
  ogretmen: string;
  ogrenci: string;
  adimlar: Adim[];
  zenginlestirme: string;
  destekleme: string;
  gunlukYasam: string;
  beceriler: string;
  bilesenler: string;
  materyaller: string[];
  diger: Array<{ etiket: string; metin: string }>;
}
export interface Ders {
  no: number;
  ad: string;
  hedef: string;
  bilesenler: string[];
  kavramlar: string[];
  onkosul: string;
  olcme: string;
  materyaller: string[];
  oncesi: { ogretmen: string; ogrenci: string };
  sonrasi: { ogretmen: string; ogrenci: string };
  evreler: Evre[];
  oneriler: Oneri[];
  kitap: string;
  kaynaklar: Kaynak[];
  diger: Array<{ etiket: string; metin: string }>;
}
export interface Cikti {
  kod: string;
  ad: string;
  dersSayisi: number | null;
  aciklama: string;
  bilesenler: Array<{ harf: string; metin: string }>;
}
export interface DersPlani {
  baslik: string;
  ozet: string;
  genel: Record<string, string>; // ders, sinif, tema, icerik, sure, kitapSayfa, hedef, alan, araclar, degerler, beceriler, gerekce…
  ciktilar: Cikti[];
  kaynaklar: Kaynak[];
  dersler: Ders[];
  diger: Array<{ etiket: string; metin: string }>;
  /** okuma özeti (yükleme penceresinde gösterilir) */
  rapor: { ders: number; evre: number; adim: number; kaynak: number; oneri: number; taninmayan: number; uyarilar: string[] };
}

// ----------------------------------------------------------------------------- yardımcılar
export const katla = (s: string) =>
  (s || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c] || c)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const temiz = (s: string) => (s || '').replace(/\s+/g, ' ').trim();
const URL_RE = /https?:\/\/[^\s\]\)>"]+/gi;

/** Etiket sözlüğü: katlanmış etiket → alan. Yeni dosyada farklı yazılan etiketler buraya eklenir. */
const ETIKET: Array<[RegExp, string]> = [
  [/^(dersin )?hedef(i)?$|^amac$|^dersin amaci$/, 'hedef'],
  [/^hedef bilesen(ler)?$|^surec bilesen(leri)?$|^alt kazanim(lar)?$/, 'bilesen'],
  [/^anahtar kavram(lar)?$|^kavram(lar)?$/, 'kavram'],
  [/^on kosul(lar)?$|^on bilgi(ler)?$|^hazir bulunusluk$/, 'onkosul'],
  [/^degerlendirme( araci| araclari)?$|^olcme( ve degerlendirme)?$|^kanit$/, 'olcme'],
  [/^materyal(ler)?$|^arac(lar)?$|^arac gerec(ler)?$|^malzeme(ler)?$/, 'materyal'],
  [/^zenginlestirme$|^ileri duzey$/, 'zenginlestirme'],
  [/^destekleme$|^destek$|^telafi$/, 'destekleme'],
  [/^gunluk yasam( baglantisi| iliskisi)?$/, 'gunlukYasam'],
  [/^beceri(ler)?$|^alan beceri(leri)?$|^kavramsal beceri(ler)?$|^egilim(ler)?$|^deger(ler)?$/, 'beceri'],
  [/^meb ders kitabi$|^ders kitabi$|^kitap$|^kaynak kitap$/, 'kitap'],
  [/^ogretmen$/, 'ogretmen'],
  [/^ogrenci$/, 'ogrenci'],
];
const etiketAlan = (et: string): string | null => {
  const k = katla(et);
  for (const [re, alan] of ETIKET) if (re.test(k)) return alan;
  return null;
};
/** "Zaman/Mekân: …" gibi öneri türü */
const ONERI_TUR: Array<[RegExp, string]> = [
  [/zaman|sure/, 'Zaman'],
  [/yanilgi|kavram yanilgisi/, 'Yanılgı'],
  [/b plani|alternatif/, 'B planı'],
  [/hazirlik/, 'Hazırlık'],
  [/guvenlik/, 'Güvenlik'],
  [/somut|anlamayi kolay/, 'Somutlaştırma'],
  [/motivasyon/, 'Motivasyon'],
  [/izlenecek|dikkat/, 'İzle'],
  [/dogruluk|olcum/, 'Ölçüm'],
  [/farklilas|destek/, 'Farklılaştırma'],
];
const oneriTuru = (et: string) => {
  const k = katla(et);
  for (const [re, t] of ONERI_TUR) if (re.test(k)) return t;
  return temiz(et).slice(0, 24) || 'Öneri';
};
const KAYNAK_TUR: Array<[RegExp, Kaynak['tur']]> = [
  // kelime başından eşleşir ("boyunca" oyun sayılmaz)
  [/\bvideo/, 'video'],
  [/\b(gorsel|resim|infografik)/, 'gorsel'],
  [/\b(oyun|wordwall|kahoot)/, 'oyun'],
  [/\b(quiz|test|sinav|tarama|soru)/, 'quiz'],
  [/\bcalisma (kagidi|yapragi)/, 'calisma'],
  [/\bfoy/, 'foy'],
  [/\betkinlik/, 'etkinlik'],
  [/\b(kitap|meb)\b/, 'kitap'],
];
const turBul = (s: string): Kaynak['tur'] => {
  const k = katla(s);
  for (const [re, t] of KAYNAK_TUR) if (re.test(k)) return t;
  return 'link';
};
/** Tür önce bağlantının adından, bulunamazsa açıklamasından */
const kaynakTuru = (ad: string, aciklama = ''): Kaynak['tur'] => {
  const t = turBul(ad);
  return t !== 'link' ? t : turBul(aciklama);
};
/** "a, b (c, d), e" → [a, b (c, d), e]: parantez içindeki virgül bölmez */
export function listeBol(s: string): string[] {
  const out: string[] = [];
  let derin = 0, cur = '';
  for (const ch of s || '') {
    if (ch === '(' || ch === '[') derin++;
    else if ((ch === ')' || ch === ']') && derin > 0) derin--;
    if ((ch === ',' || ch === ';') && derin === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map(temiz).filter(Boolean);
}

/** "Etiket: değer" (etiket kısa olmalı; cümle içindeki iki nokta sayılmaz) */
function etiketli(s: string): { etiket: string; deger: string } | null {
  const m = /^([^:]{2,40}):\s*(.*)$/s.exec(s.trim());
  if (!m) return null;
  const et = m[1].trim();
  if (/https?$/i.test(et) || et.split(/\s+/).length > 5) return null;
  return { etiket: et, deger: m[2].trim() };
}

/** Öğretmen metnini eylem adımlarına böler (tırnak içi = sor/söyle; "tahtaya … yaz" = tahta; "s. 63" = sayfa) */
export function adimlaraBol(metin: string): Adim[] {
  const t = temiz(metin);
  if (!t) return [];
  // tırnak içindeki noktalar bölmesin diye geçici koruma
  const korunan: string[] = [];
  const k = t.replace(/[“"«]([^”"»]+)[”"»]/g, (_, x) => {
    korunan.push(x);
    return `\u0000${korunan.length - 1}\u0000`;
  });
  const cumleler = k
    // Aşama 707: geriye bakış (?<=…) Safari 16.4 öncesinde hata verir; nokta korunarak işaretle bölünür (sonuç aynı)
    .replace(/([.;!?])\s+(?=[A-ZÇĞİÖŞÜ0-9“"\u0000])/g, '$1\u0002')
    .split('\u0002')
    .map((c) => c.trim())
    .filter(Boolean);
  const geri = (s: string) => s.replace(/\u0000(\d+)\u0000/g, (_, i) => `“${korunan[Number(i)]}”`);
  const adimlar = cumleler.map((c0) => {
    const c = geri(c0);
    const tirnak = Array.from(c.matchAll(/“([^”]+)”/g)).map((m) => m[1].trim());
    const tahta: string[] = [];
    if (/tahtaya/i.test(c)) {
      const m = /tahtaya\s+(.+?)(?:\s+(?:yazın|yazdırın|yazarak|çizin|açın|ekleyin)|[;.]|$)/i.exec(c);
      if (m) {
        const ic = Array.from(m[1].matchAll(/“([^”]+)”/g)).map((x) => x[1].trim());
        tahta.push(...(ic.length ? ic : [m[1].replace(/[“”"]/g, '').trim()]));
      }
    }
    const sor = tirnak.filter((x) => /\?\s*$/.test(x) && !tahta.includes(x));
    const alinti = tirnak.filter((x) => !sor.includes(x) && !tahta.includes(x));
    const sayfa = Array.from(c.matchAll(/(\d{1,3}(?:\s*[–-]\s*\d{1,3})?)\.\s*sayfa|s\.\s*(\d{1,3}(?:\s*[–-]\s*\d{1,3})?)/gi)).map((m) => (m[1] || m[2]).replace(/\s/g, ''));
    return { metin: c, sor, alinti, tahta, sayfa, gruplama: /grup|eşleş|ikişer|üçer|dörder/i.test(c) } as Adim;
  });
  // Aşama 482: "Beklenen cevap: …" cümlesi kendi adımı olmaz, önceki sorunun cevabı olur; cümle içi "(Beklenen cevap: …)" de ayrılır
  const out: Adim[] = [];
  for (const ad of adimlar) {
    const tam = /^(?:beklenen|olası|olasi|doğru|dogru)\s*(?:cevap|yanıt|yanit)(?:lar|lar[ıi])?\s*[:\-–]\s*(.+)$/i.exec(ad.metin) || /^cevap(?:lar)?\s*[:\-–]\s*(.+)$/i.exec(ad.metin);
    if (tam && out.length) {
      const son = out[out.length - 1];
      son.cevap = son.cevap ? `${son.cevap} ${tam[1].trim()}` : tam[1].trim();
      continue;
    }
    const ic = /\s*[(\[]\s*(?:beklenen|olası|olasi|doğru|dogru)\s*(?:cevap|yanıt|yanit)[^:)\]]*[:\-–]\s*([^)\]]+)[)\]]/i.exec(ad.metin);
    if (ic) {
      ad.cevap = ic[1].trim();
      ad.metin = ad.metin.replace(ic[0], '').trim();
    }
    out.push(ad);
  }
  return out;
}

// ----------------------------------------------------------------------------- satırlara açma
type Satir = { metin: string; tablo: boolean; hucre?: string[] };
function satirlar(bloklar: Blok[]): Satir[] {
  const out: Satir[] = [];
  for (const b of bloklar) {
    if (b.tur === 'p') {
      const m = temiz(b.metin);
      if (m) out.push({ metin: m, tablo: false });
      continue;
    }
    for (const r of b.satirlar) {
      const h = r.map((c) => c.trim());
      const dolu = h.filter(Boolean);
      if (!dolu.length) continue;
      out.push({ metin: dolu.join(' | '), tablo: true, hucre: h });
    }
  }
  return out;
}

const DERS_RE = /^(?:ders\s*(\d{1,2})|(\d{1,2})\s*\.\s*ders)\b\s*(.*)$/i;
const EVRE_RE = /^(\d{1,2})\s*[–-]\s*(\d{1,2})\s*(?:dk|dakika|')\.?\s*(.*)$/i;
const EVRE_ADLARI = /^(giris|isinma|merak|kesfet|kesif|acikla|aciklama|derinlestir|derinlesme|islenis|uygulama|degerlendir|degerlendirme|kapanis|sonuc|ozet|etkinlik)$/;

/** Belgeyi okur. Hiçbir satır kaybolmaz: tanınmayanlar `diger` alanlarına düşer. */
export function dersPlaniOku(bloklar: Blok[]): DersPlani {
  const S = satirlar(bloklar);
  const plan: DersPlani = { baslik: '', ozet: '', genel: {}, ciktilar: [], kaynaklar: [], dersler: [], diger: [], rapor: { ders: 0, evre: 0, adim: 0, kaynak: 0, oneri: 0, taninmayan: 0, uyarilar: [] } };
  let ders: Ders | null = null;
  let evre: Evre | null = null;
  let bolum: 'genel' | 'oncesi' | 'sonrasi' | 'akis' | 'oneri' = 'genel';
  let rol: 'ogretmen' | 'ogrenci' | null = null;
  let cikti: Cikti | null = null;
  const kitapSonradan = new Map<number, string>();

  const yeniDers = (no: number, ad: string): Ders => ({
    no, ad, hedef: '', bilesenler: [], kavramlar: [], onkosul: '', olcme: '', materyaller: [], oncesi: { ogretmen: '', ogrenci: '' }, sonrasi: { ogretmen: '', ogrenci: '' }, evreler: [], oneriler: [], kitap: '', kaynaklar: [], diger: [],
  });
  const ekle = (a: string, b: string) => (a ? `${a} ${b}` : b);
  const digerYaz = (etiket: string, metin: string) => {
    plan.rapor.taninmayan++;
    (evre ? evre.diger : ders ? ders.diger : plan.diger).push({ etiket, metin });
  };
  const kaynakEkle = (k: Kaynak) => (ders ? ders.kaynaklar : plan.kaynaklar).push(k);
  const urlYakala = (s: string, ad: string) => {
    const urls = s.match(URL_RE);
    if (!urls) return false;
    for (const u of urls) {
      const aciklama = temiz(s.replace(URL_RE, '').replace(/[\[\]→>🔗📌]+/g, ' ').replace(/\(([^)]*)\)/, '$1'));
      kaynakEkle({ tur: kaynakTuru(ad, aciklama), ad: temiz(ad) || aciklama.slice(0, 40) || 'Bağlantı', aciklama, url: u });
    }
    return true;
  };

  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    const t = s.metin;
    const k = katla(t);

    // --- yalnız başlık olarak "Öğretmene öneriler": altındaki maddeler öneridir (sonraki ders / evre başlığına kadar)
    if (/^ogretmene (oneriler|notlar|ipuclari)$|^oneriler$|^ogretmen notu$/.test(k)) {
      bolum = 'oneri';
      evre = null;
      rol = null;
      continue;
    }
    // bağlantı satırı öneri sayılmaz (aşağıda kaynak olarak okunur)
    if (bolum === 'oneri' && ders && !DERS_RE.test(t) && !EVRE_RE.test(t) && !/https?:\/\//i.test(t)) {
      const m = t.replace(/^[•▸\-–*]\s*/, '');
      const e = etiketli(m);
      ders.oneriler.push(e ? { tur: oneriTuru(e.etiket), metin: temiz(e.deger) } : { tur: 'Öneri', metin: temiz(m) });
      plan.rapor.oneri++;
      continue;
    }
    // --- "ÖĞRETMENE ÖNERİLER" kutusu (tablo ya da paragraf): ▸ maddeleri
    if (/^ogretmene oneriler/.test(k)) {
      const maddeler = t.split(/▸|•|\s\/\s(?=[A-ZÇĞİÖŞÜ][^:]{1,30}:)/).slice(1);
      for (const m of maddeler) {
        const e = etiketli(m.replace(/^[\s/|]+/, ''));
        const o = e ? { tur: oneriTuru(e.etiket), metin: temiz(e.deger.replace(/\s\/\s*$/, '')) } : { tur: 'Öneri', metin: temiz(m.replace(/[\s/|]+$/, '')) };
        if (!o.metin) continue;
        (ders ? ders.oneriler : plan.diger).push(o as any);
        plan.rapor.oneri++;
      }
      continue;
    }

    // --- link tablosu satırı (Materyal | Açıklama | Link)
    if (s.tablo && s.hucre && URL_RE.test(t)) {
      URL_RE.lastIndex = 0;
      const h = s.hucre;
      urlYakala(t, h[0] || '');
      continue;
    }
    URL_RE.lastIndex = 0;
    if (s.tablo && s.hucre && /^materyal$|^tur$/.test(katla(s.hucre[0])) && /link|baglanti/.test(katla(t))) continue; // başlık satırı

    // --- dosya sonunda toplu kitap sayfası: "Ders 3 (…): MEB s. 91, 92"
    const kd = /^ders\s*(\d{1,2})\s*\([^)]*\)\s*:\s*(.+)$/i.exec(t);
    if (kd && !s.tablo) {
      kitapSonradan.set(Number(kd[1]), temiz(kd[2]));
      continue;
    }

    // --- ders başlığı
    const dm = DERS_RE.exec(t);
    // "Ders 3 Başlık", "3. Ders: Başlık", "Ders 3 – Başlık" (ayraçtan sonra kitap/süre bilgisi gelen satır ders başı sayılmaz)
    const dersAdi = dm ? temiz(dm[3].replace(/^\s*[:–—.-]\s*/, '')) : '';
    if (dm && !s.tablo && !/\bMEB\b|\bs\.\s*\d|sayfa|^\d+\s*(dk|dakika|saat)/i.test(dersAdi) && dersAdi.length <= 120) {
      const no = Number(dm[1] || dm[2]);
      ders = yeniDers(no, dersAdi);
      plan.dersler.push(ders);
      evre = null;
      bolum = 'genel';
      rol = null;
      cikti = null;
      continue;
    }

    // --- evre başlığı (dakika aralığı) ya da yalnız evre adı
    const em = EVRE_RE.exec(t);
    if (ders && em) {
      const kalan = temiz(em[3]);
      // evre adı ilk sözcüktür (GİRİŞ, İŞLENİŞ, KAPANIŞ, Keşfet…); Türkçe büyük harf için katlanmış karşılaştırma
      const ilk = kalan.split(/\s+/)[0] || '';
      const ad = EVRE_ADLARI.test(katla(ilk)) ? ilk : '';
      evre = { bas: Number(em[1]), bit: Number(em[2]), ad: ad ? ad.toLocaleUpperCase('tr-TR') : '', baslik: temiz(kalan.slice(ad.length)), ogretmen: '', ogrenci: '', adimlar: [], zenginlestirme: '', destekleme: '', gunlukYasam: '', beceriler: '', bilesenler: '', materyaller: [], diger: [] };
      ders.evreler.push(evre);
      bolum = 'akis';
      rol = null;
      continue;
    }
    if (/^\d+\s*dakikalik akis$|^ders akisi$|^akis$/.test(k)) {
      bolum = 'akis';
      continue;
    }
    if (/^ders oncesi$|^dersten once$|^hazirlik$/.test(k)) {
      bolum = 'oncesi';
      evre = null;
      rol = null;
      continue;
    }
    if (/^ders sonrasi$|^dersten sonra$/.test(k)) {
      bolum = 'sonrasi';
      evre = null;
      rol = null;
      continue;
    }
    if (/^ogretmen aksiyon(lari)?$|^ogretmen etkinlik(leri)?$|^ogretmen ne yapar$/.test(k)) {
      rol = 'ogretmen';
      continue;
    }
    if (/^ogrenci aksiyon(lari)?$|^ogrenci etkinlik(leri)?$|^ogrenci ne yapar$/.test(k)) {
      rol = 'ogrenci';
      continue;
    }

    // --- öğrenme çıktısı: "FB.6.2.3  Sürat ve hız…  (5 ders)" ve altında "a) …"
    const cm = /^([A-ZÇĞİÖŞÜ]{1,5}(?:\.[A-ZÇĞİÖŞÜ]{1,3})?\.\d+(?:\.\d+){1,3})\.?\s+(.+?)\s*(?:\((\d+)\s*ders\))?$/.exec(t); // FB.6.2.3, T.O.6.1.2, MAT.6.1.1
    if (!ders && cm && !/•/.test(t)) {
      if (!plan.ciktilar.some((c) => c.kod === cm[1])) {
        cikti = { kod: cm[1], ad: temiz(cm[2]), dersSayisi: cm[3] ? Number(cm[3]) : null, aciklama: '', bilesenler: [] };
        plan.ciktilar.push(cikti);
      }
      continue;
    }
    const bm = /^([a-zçğıöşü])\)\s*(.+)$/.exec(t);
    if (!ders && cikti && bm) {
      cikti.bilesenler.push({ harf: bm[1], metin: temiz(bm[2]) });
      continue;
    }
    // çıktının hemen altındaki açıklama cümlesi (etiketsiz)
    if (!ders && cikti && !cikti.aciklama && !cikti.bilesenler.length && !etiketli(t) && !s.tablo && t.length > 40 && !URL_RE.test(t)) {
      URL_RE.lastIndex = 0;
      cikti.aciklama = t;
      continue;
    }
    URL_RE.lastIndex = 0;

    // --- iki sütunlu bilgi tablosu → "etiket: değer"
    let ev = s.tablo && s.hucre && s.hucre.filter(Boolean).length === 2 ? { etiket: s.hucre.filter(Boolean)[0], deger: s.hucre.filter(Boolean)[1] } : etiketli(t);
    // öğretmen / öğrenci metni içindeki "Şunu gösterin: …" cümlesi etiket değildir (yalnız bilinen etiketler kesilir)
    if (ev && ders && rol && !etiketAlan(ev.etiket)) ev = null;

    // --- bağlantı satırı (🔗 FÖY →→ [url])
    if (URL_RE.test(t)) {
      URL_RE.lastIndex = 0;
      const ad = t.split(/→|\[|https?:/)[0].replace(/[🔗📌]/g, '').trim();
      urlYakala(t, ad);
      continue;
    }
    URL_RE.lastIndex = 0;

    if (ev) {
      const alan = etiketAlan(ev.etiket);
      const d = temiz(ev.deger);
      // ders dışı (genel bilgiler)
      if (!ders) {
        plan.genel[katla(ev.etiket).replace(/\s+/g, '_')] = d;
        continue;
      }
      if (bolum === 'oncesi' || bolum === 'sonrasi') {
        if (alan === 'ogretmen' || alan === 'ogrenci') {
          ders[bolum][alan] = ekle(ders[bolum][alan], d);
          continue;
        }
      }
      if (alan === 'kitap') {
        ders.kitap = ekle(ders.kitap, d);
        continue;
      }
      if (evre) {
        if (alan === 'zenginlestirme') evre.zenginlestirme = ekle(evre.zenginlestirme, d);
        else if (alan === 'destekleme') evre.destekleme = ekle(evre.destekleme, d);
        else if (alan === 'gunlukYasam') evre.gunlukYasam = ekle(evre.gunlukYasam, d);
        else if (alan === 'beceri') evre.beceriler = ekle(evre.beceriler, d);
        else if (alan === 'bilesen') evre.bilesenler = ekle(evre.bilesenler, d);
        else if (alan === 'materyal') evre.materyaller.push(...listeBol(d));
        else if ((alan === 'ogretmen' || alan === 'ogrenci') && d) evre[alan] = ekle(evre[alan], d);
        else digerYaz(ev.etiket, d);
        continue;
      }
      if (alan === 'hedef') ders.hedef = ekle(ders.hedef, d);
      else if (alan === 'bilesen') ders.bilesenler.push(...listeBol(d));
      else if (alan === 'kavram') ders.kavramlar.push(...listeBol(d));
      else if (alan === 'onkosul') ders.onkosul = ekle(ders.onkosul, d);
      else if (alan === 'olcme') ders.olcme = ekle(ders.olcme, d);
      else if (alan === 'materyal') ders.materyaller.push(...listeBol(d));
      else digerYaz(ev.etiket, d);
      continue;
    }

    // --- serbest metin: bağlama göre yerleşir
    if (!ders) {
      if (!plan.baslik && i < 4 && t.length < 60) plan.baslik = t;
      else if (!plan.ozet && t.length > 60) plan.ozet = t;
      else if (/^[A-ZÇĞİÖŞÜ]{1,4}\.\d/.test(t) && /•/.test(t)) continue; // çıktı özet satırı
      else if (/^ogrenme ciktilari$|^ders plani$/.test(k)) continue;
      else digerYaz('', t);
      continue;
    }
    if (evre && rol) {
      evre[rol] = ekle(evre[rol], t);
      continue;
    }
    if ((bolum === 'oncesi' || bolum === 'sonrasi') && rol) {
      ders[bolum][rol] = ekle(ders[bolum][rol], t);
      continue;
    }
    digerYaz('', t);
  }

  for (const d of plan.dersler) {
    if (!d.kitap && kitapSonradan.has(d.no)) d.kitap = kitapSonradan.get(d.no)!;
    for (const e of d.evreler) {
      e.adimlar = adimlaraBol(e.ogretmen);
      plan.rapor.adim += e.adimlar.length;
    }
    plan.rapor.evre += d.evreler.length;
    plan.rapor.kaynak += d.kaynaklar.length;
    if (!d.evreler.length) plan.rapor.uyarilar.push(`Ders ${d.no}: ders akışı (dakika aralıkları) bulunamadı.`);
    if (!d.hedef) plan.rapor.uyarilar.push(`Ders ${d.no}: hedef bulunamadı.`);
  }
  // kodsuz plan: "Öğrenme çıktısı: …" / "Kazanım: …" satırı çıktı sayılır (kart ve başlık için)
  if (!plan.ciktilar.length) {
    for (const [k, v] of Object.entries(plan.genel)) {
      if (/^(ogrenme_ciktis|kazanim)/.test(k) && v && !/^\d+\s*\(/.test(v)) {
        for (const parca of v.split(/\s*[·;]\s*/).filter(Boolean)) plan.ciktilar.push({ kod: '', ad: temiz(parca), dersSayisi: null, aciklama: '', bilesenler: [] });
        break;
      }
    }
  }
  plan.rapor.ders = plan.dersler.length;
  plan.rapor.kaynak += plan.kaynaklar.length;
  if (!plan.dersler.length) plan.rapor.uyarilar.push('Dosyada "Ders 1", "Ders 2"… başlıkları bulunamadı.');
  return plan;
}
