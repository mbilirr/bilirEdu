// Aşama 713 (B7-01): iPhone / Mac fotoğrafı (HEIC / HEIF) yüklemeden önce JPEG'e çevrilir. Bu biçimi yalnız Safari
// gösteriyor; Windows ve Android'deki öğretmen / öğrenci dosyayı açamıyordu. Çeviri tarayıcının kendi çözücüsüyle
// yapılır (Safari'de vardır); çözemeyen tarayıcıda açık uyarı verilir. Dış kütüphane ya da sunucu yok.
export const heicMi = (f: File): boolean => /image\/hei[cf]/i.test(f.type) || /\.(heic|heif)$/i.test(f.name);

export async function heicJpegYap(f: File, enUzunKenar = 2400): Promise<File> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, hata) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => hata(new Error('cozulemedi'));
      i.src = url;
    });
    const k = Math.min(1, enUzunKenar / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('cozulemedi');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    c.width = c.height = 0;
    if (!blob) throw new Error('cozulemedi');
    return new File([blob], f.name.replace(/\.(heic|heif)$/i, '') + '.jpg', { type: 'image/jpeg', lastModified: f.lastModified });
  } catch {
    throw new Error('Bu fotoğraf HEIC biçiminde ve bu tarayıcı çeviremiyor. Telefonda "En Uyumlu" (JPG) ayarıyla çekin ya da fotoğrafı JPG olarak kaydedip yükleyin.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
