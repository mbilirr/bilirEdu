// ============================================================================
// Aşama 450: ARŞİV BELGE KAPAĞI — PDF'in ilk sayfası küçük resim olarak (tamamen tarayıcıda).
//  • Yüklerken bir kez üretilir: 320 px enli WebP (~15–25 KB; WebP yazamayan tarayıcıda JPEG).
//  • Depoda belgenin yanında durur (belge/<kullanıcı>/kapak/<belge>.webp); belgeyi gören kapağı da görür.
//  • Rafta yalnız ekrandaki kartların kapakları tek istekte imzalı bağlantıyla gelir; tarayıcı önbelleğe alır.
// ============================================================================
// Aşama 597 (hız raporu H8): kitapçık modülü yalnız kapak üretilirken iner (eskiden veri katmanı üzerinden ana dosyaya giriyordu)

export const KAPAK_EN = 320;

export interface Kapak {
  blob: Blob;
  sayfa: number; // belgenin sayfa sayısı
}

/** pdf.js sayfasından kapak resmi (okuyucu açıkken eski belgeye kapak için de kullanılır) */
export async function sayfadanKapak(page: any, sayfaSayisi: number): Promise<Kapak | null> {
  const vp1 = page.getViewport({ scale: 1 });
  const olcek = KAPAK_EN / vp1.width;
  const vp = page.getViewport({ scale: olcek });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const al = (tur: string, kalite: number) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, tur, kalite));
  let blob = await al('image/webp', 0.74);
  if (!blob || blob.type !== 'image/webp') blob = await al('image/jpeg', 0.78); // Safari'nin eski sürümleri WebP yazamaz
  canvas.width = canvas.height = 0; // belleği hemen bırak
  return blob ? { blob, sayfa: sayfaSayisi } : null;
}

/** Seçilen PDF dosyasının kapağı; okunamazsa null (yükleme yine olur, kapak düz görünür) */
export async function pdfKapakUret(dosya: File): Promise<Kapak | null> {
  try {
    const { loadPdfJs } = await import('./deneme/kitapcik');
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: new Uint8Array(await dosya.arrayBuffer()), isEvalSupported: false }).promise;
    try {
      return await sayfadanKapak(await doc.getPage(1), doc.numPages);
    } finally {
      void doc.destroy();
    }
  } catch {
    return null;
  }
}

/** Kapağın depodaki yolu (yükleyenin klasöründe, belgeye özgü) */
export const kapakYolu = (uid: string, belgeId: string, blob: Blob) =>
  `belge/${uid}/kapak/${belgeId.replace(/[^A-Za-z0-9_-]+/g, '_')}.${blob.type === 'image/jpeg' ? 'jpg' : 'webp'}`;
