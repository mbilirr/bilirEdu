// ============================================================================
// Aşama 636: BİLDİRİM ADRESİ — telefon bildirimine dokununca açılacak yer (saf işlevler; pencere/ağ yok).
//  Adres biçimi: /?ac=<JSON>#/teacher/<bölüm>   (sunucu: api/push.js bildirimAdresi aynı biçimi yazar)
//   - hash  : bölüm (#/teacher/etuts, #/student/homework …) — App ve öğrenci portalı zaten adresten okur
//   - ac.ui : bölümün alt sayfası (useHistoryState anahtarı → değer; menüdeki altSayfaIste ile aynı yol)
//   - ac.odak: kayıt odağı (quickFocus; ör. 'ders' = classId|tarih|sira, 'yonetim' = genel)
//   - ac.soru: Aşama 686 — öğrencinin Soru Takibi sayfası ({ o: öğrenci, g: koçluk grubu yedeği })
//  Adres dışarıdan da yazılabileceği için YALNIZ izinli anahtar ve değerler kabul edilir; gerisi yok sayılır.
// ============================================================================

export type BildirimOdakTuru = 'ders' | 'yonetim';
export interface BildirimSoru {
  o: string;
  g?: string;
}
export interface BildirimAc {
  ui: Array<[string, unknown]>;
  odak: { type: BildirimOdakTuru; id: string } | null;
  soru?: BildirimSoru; // Aşama 686
}

// anahtar → izinli değerler (alt sayfa adları altSayfalar.ts / veliSekme.ts ile aynı)
const UI_DEGERLERI: Record<string, readonly string[]> = {
  'students.tab': ['kocluk'],
  'etut.view': ['attendance'],
  'messages.section': ['inbox'],
  'talep.sekme': ['gelen', 'taleplerim'],
  'veli.sekme': ['gelen', 'notlar', 'toplanti'],
};
const DOSYA_SEKMELERI = ['ozet', 'plan', 'soru', 'kocluk'] as const; // koçluk öğrenci dosyası (OgrenciPenceresi)
const KIMLIK = /^[0-9a-zA-Z-]{1,64}$/;
const DERS_ODAK = /^[0-9a-zA-Z-]{1,64}\|\d{4}-\d{2}-\d{2}\|\d{1,2}$/;
const YONETIM_ODAK = ['genel'];

function koclukOgrenci(v: unknown): { g: string; o: string; s?: string } | null {
  if (!v || typeof v !== 'object') return null;
  const { g, o, s } = v as Record<string, unknown>;
  if (typeof g !== 'string' || typeof o !== 'string' || !KIMLIK.test(g) || !KIMLIK.test(o)) return null;
  return typeof s === 'string' && (DOSYA_SEKMELERI as readonly string[]).includes(s) ? { g, o, s } : { g, o };
}

function soruHedefi(v: unknown): BildirimSoru | null {
  if (!v || typeof v !== 'object') return null;
  const { o, g } = v as Record<string, unknown>;
  if (typeof o !== 'string' || !KIMLIK.test(o)) return null;
  return typeof g === 'string' && KIMLIK.test(g) ? { o, g } : { o };
}

/**
 * Aşama 686: Soru Takibi bildirimi nereye açılır. 'soru' = Soru Takibi'nde o öğrenci; 'kocluk' = koçluk dosyasının
 * Soru sekmesi (bölüm kapalı ya da öğrenci koçun listesinde yok: başka kurumdan koçluk öğrencisi);
 * null = öğrenci listesi henüz yüklenmedi, beklenir.
 */
export function soruHedefSec(bolumAcik: boolean, ogrenciler: ReadonlyArray<{ id: string }>, o: string): 'soru' | 'kocluk' | null {
  if (!bolumAcik) return 'kocluk';
  if (ogrenciler.some((s) => s.id === o)) return 'soru';
  return ogrenciler.length ? 'kocluk' : null;
}

/** ?ac= değerini çözer ve süzer (bozuk / izinsiz içerik boş döner) */
export function bildirimAcCoz(ham: string | null | undefined): BildirimAc {
  const bos: BildirimAc = { ui: [], odak: null };
  if (!ham || ham.length > 600) return bos;
  let v: any;
  try {
    v = JSON.parse(ham);
  } catch {
    return bos;
  }
  if (!v || typeof v !== 'object') return bos;
  const ui: Array<[string, unknown]> = [];
  if (v.ui && typeof v.ui === 'object') {
    for (const [k, d] of Object.entries(v.ui as Record<string, unknown>)) {
      if (k === 'kocluk.ogrenci') {
        const ko = koclukOgrenci(d);
        if (ko) ui.push([k, ko]);
      } else if (typeof d === 'string' && UI_DEGERLERI[k]?.includes(d)) ui.push([k, d]);
    }
  }
  let odak: BildirimAc['odak'] = null;
  const o = v.odak;
  if (o && typeof o === 'object' && typeof o.id === 'string') {
    if (o.type === 'ders' && DERS_ODAK.test(o.id)) odak = { type: 'ders', id: o.id };
    else if (o.type === 'yonetim' && YONETIM_ODAK.includes(o.id)) odak = { type: 'yonetim', id: o.id };
  }
  const soru = soruHedefi(v.soru);
  return soru ? { ui, odak, soru } : { ui, odak };
}
