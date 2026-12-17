// ============================================================================
// Aşama 487: talep eki — tür / boyut kuralları (sql/487 ile aynı) ve fotoğrafı yüklemeden önce küçültme.
//  Ek: en çok 3 dosya, her biri en çok 5 MB; fotoğraf (jpeg, png, webp, heic) ya da PDF. Fotoğraflar uzun kenarı 1600 px'e
//  küçültülüp JPEG yapılır (telefon fotoğrafı ~4 MB → ~250 KB; depo ve indirme maliyeti düşer).
// ============================================================================
export const TALEP_EK = {
  en: 3,
  boyut: 5 * 1024 * 1024,
  tipler: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'],
  kenar: 1600,
} as const;

export const ekTipiUygun = (tip: string): boolean => (TALEP_EK.tipler as readonly string[]).includes(tip);

/** Dosya adı → depo için güvenli ad (ASCII, kısa); uzantı korunur */
export function ekDepoAdi(ad: string, tip: string): string {
  const harf: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' };
  const taban = ad.replace(/\.[^.]*$/, '').replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => harf[c] || c).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'dosya';
  const uzanti = tip === 'application/pdf' ? 'pdf' : tip === 'image/png' ? 'png' : tip === 'image/webp' ? 'webp' : tip === 'image/heic' || tip === 'image/heif' ? 'heic' : 'jpg';
  return `${taban}.${uzanti}`;
}

export interface HazirEk {
  blob: Blob;
  tip: string;
  ad: string;
}

/** Seçilen dosyayı yüklemeye hazırlar; uygunsuzsa Türkçe hata fırlatır */
export async function ekHazirla(dosya: File): Promise<HazirEk> {
  const tip = dosya.type || (/\.pdf$/i.test(dosya.name) ? 'application/pdf' : '');
  if (!ekTipiUygun(tip)) throw new Error(`"${dosya.name}" eklenemez: yalnız fotoğraf ve PDF.`);
  // Aşama 751 (B5-01): HEIC de aşağıda JPEG'e çevrilmeye çalışılır (Windows / Android'de açılır, konum bilgisi düşer);
  // tarayıcı çözemezse eskisi gibi olduğu gibi yüklenir.
  if (tip === 'application/pdf') {
    if (dosya.size > TALEP_EK.boyut) throw new Error(`"${dosya.name}" 5 MB sınırını aşıyor.`);
    return { blob: dosya, tip, ad: dosya.name };
  }
  try {
    const bmp = await createImageBitmap(dosya, { imageOrientation: 'from-image' });
    const olcek = Math.min(1, TALEP_EK.kenar / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * olcek));
    const h = Math.max(1, Math.round(bmp.height * olcek));
    const tuval = document.createElement('canvas');
    tuval.width = w;
    tuval.height = h;
    const cx = tuval.getContext('2d');
    if (!cx) throw new Error('tuval yok');
    cx.fillStyle = '#fff'; // saydam PNG siyah olmasın
    cx.fillRect(0, 0, w, h);
    cx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((ok) => tuval.toBlob(ok, 'image/jpeg', 0.82));
    if (blob && blob.size <= TALEP_EK.boyut) return { blob, tip: 'image/jpeg', ad: dosya.name };
  } catch {
    /* çözülemeyen fotoğraf: aşağıda olduğu gibi denenir */
  }
  if (dosya.size > TALEP_EK.boyut) throw new Error(`"${dosya.name}" ${tip === 'image/heic' || tip === 'image/heif' ? '' : 'küçültülemedi ve '}5 MB sınırını aşıyor.`);
  return { blob: dosya, tip, ad: dosya.name };
}
