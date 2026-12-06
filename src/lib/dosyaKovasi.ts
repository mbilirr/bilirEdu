// ============================================================================
// Aşama 560: KURUM BAŞINA BELGE YÜKLEME BOYUTU (10 / 25 / 50 / 100 MB)
//  Sistem sahibi kuruma boyut verir (kurumlar.dosya_siniri_mb). Sunucu boyutu depo kutusuyla zorlar:
//  her boyutun kendi kutusu vardır (okul-dosyalari = 10 MB, okul-dosyalari-25/-50/-100). Dosya, sığdığı
//  EN KÜÇÜK kutuya yüklenir; büyük kutudaki dosyanın adı "b<boyut>-" ile başlar, böylece kayıttaki
//  storage://<yol> adresi değişmeden kutu yoldan bulunur (eski dosyalar ve kayıtlar aynen çalışır).
//  Büyük kutuya yüklemeyi depo kuralı (zz560) kişinin sınırına göre ayrıca denetler.
//  Bu dosya saf yardımcılardır (depo bağlantısı yok; testlerde de çalışır). Yükleme: fileStorage.ts.
// ============================================================================
export const DOSYA_SINIR_SECENEKLERI = [10, 25, 50, 100] as const;
export type DosyaSiniriMb = (typeof DOSYA_SINIR_SECENEKLERI)[number];
export const VARSAYILAN_DOSYA_SINIRI: DosyaSiniriMb = 10;
const MB = 1024 * 1024;
export const MAX_UPLOAD_BYTES = VARSAYILAN_DOSYA_SINIRI * MB; // 560 SQL'i yokken (ve kurumsuz hesapta) sınır
export const MAX_UPLOAD_LABEL = `${VARSAYILAN_DOSYA_SINIRI} MB`;

export const dosyaSiniriMesaji = (mb: number) =>
  `Dosya ${mb} MB sınırını aşıyor. Büyük videoları YouTube, büyük dosyaları Google Drive bağlantısı olarak ekleyebilirsiniz.`;
export const UPLOAD_LIMIT_MESSAGE = dosyaSiniriMesaji(VARSAYILAN_DOSYA_SINIRI);

export const FILE_BUCKET = 'okul-dosyalari';
const kovaAdi = (mb: DosyaSiniriMb) => (mb === VARSAYILAN_DOSYA_SINIRI ? FILE_BUCKET : `${FILE_BUCKET}-${mb}`);
const BUYUK_KOVA_ADI = /^b(25|50|100)-\d{13}-/;

/** Yolun bulunduğu depo kutusu (dosya adındaki "b<boyut>-" önekinden; yoksa 10 MB kutusu) */
export function storageBucketOf(path: string): string {
  const ad = path.slice(path.lastIndexOf('/') + 1);
  const m = BUYUK_KOVA_ADI.exec(ad);
  return m ? kovaAdi(Number(m[1]) as DosyaSiniriMb) : FILE_BUCKET;
}

export const gecerliSinir = (v: unknown): DosyaSiniriMb =>
  (DOSYA_SINIR_SECENEKLERI as readonly number[]).includes(Number(v)) ? (Number(v) as DosyaSiniriMb) : VARSAYILAN_DOSYA_SINIRI;

/** Dosyanın sığdığı en küçük boyut (sınırı aşıyorsa null) */
export function dosyaKovasiSec(bytes: number, sinirMb: number): DosyaSiniriMb | null {
  for (const mb of DOSYA_SINIR_SECENEKLERI) {
    if (mb > sinirMb) break;
    if (bytes <= mb * MB) return mb;
  }
  return null;
}
