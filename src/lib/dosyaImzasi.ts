// Aşama 718 (B7-04): dosyanın ilk baytlarına bakarak türünü doğrular (uzantı ve tarayıcının verdiği tür yanıltabilir).
// PDF: "%PDF-" (ilk 1 KB içinde; bazı üreticiler başa birkaç bayt koyar). Fotoğraf: JPEG, PNG, GIF, WEBP, HEIC/HEIF.
export async function dosyaImzasiUygun(file: Blob, tur: 'pdf' | 'image'): Promise<boolean> {
  let b: Uint8Array;
  try {
    b = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  } catch {
    return true; // okunamadıysa eski davranış (yükleme sunucu kurallarıyla sürer)
  }
  if (b.length < 4) return false;
  const ascii = (bas: number, s: string) => s.split('').every((c, i) => b[bas + i] === c.charCodeAt(0));
  if (tur === 'pdf') {
    for (let i = 0; i + 5 <= b.length; i++) if (ascii(i, '%PDF-')) return true;
    return false;
  }
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true; // JPEG
  if (b[0] === 0x89 && ascii(1, 'PNG')) return true; // PNG
  if (ascii(0, 'GIF8')) return true; // GIF
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return true; // WEBP
  if (ascii(4, 'ftyp') && /^(heic|heix|hevc|heim|heis|mif1|msf1|avif)$/.test(String.fromCharCode(...b.slice(8, 12)))) return true; // HEIC / HEIF / AVIF
  return false;
}
