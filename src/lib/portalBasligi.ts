// ============================================================================
// Aşama 473: SEÇİLİ PORTAL, VERİTABANINA BAŞLIKLA BİLDİRİLİR.
//  Kurumda birden çok görevi olan kişi portal seçer (idare, rehberlik, ölçme, öğretmen, etüt). Eskiden seçim yalnız ekranı
//  daraltıyordu; veritabanı kişinin TÜM rolleriyle cevap veriyordu (öğretmen portalında bile müdür gibi bütün kurum).
//  Şimdi her veri isteğine `x-portal` başlığı eklenir; veritabanı (sql/473) rolleri o portalın rolleriyle KESER.
//  Başlık yalnızca DARALTIR: kişi başlığı değiştirse de hiçbir zaman gerçek rollerinden fazlasını alamaz.
//  Başlıksız istek (tek görevli kişi, kurum yöneticisi portalı, sistem sahibi) eskisi gibi çalışır.
// ============================================================================
import { loadPortalSecim } from '../services/kurumTanimlari';

/** Veritabanının tanıdığı portallar (kurum yöneticisi portalı = tam görünüm: başlık gönderilmez) */
const BASLIKLI_PORTALLAR = ['idare', 'rehberlik', 'olcme', 'ogretmen', 'etut'] as const;

/** Rolleri okuyan kimlik / yetki KEŞFİ istekleri başlıksız gider: portal listesi kişinin gerçek rollerinden çıkar */
const BASLIKSIZ = /\/rest\/v1\/rpc\/(my_kurum|student_my_kurum)(\?|$)/;

/** Bu sekmedeki portal seçimi (yoksa ya da başlıksız portalsa null) */
export function portalBasligi(oku: () => { p: string } | null = loadPortalSecim): string | null {
  try {
    const s = oku();
    return s && (BASLIKLI_PORTALLAR as readonly string[]).includes(s.p) ? s.p : null;
  } catch {
    return null;
  }
}

/** fetch sarmalayıcı: veri isteklerine portal başlığını ekler (kimlik / yetki keşfi istekleri hariç) */
export function portalFetchYap(temel: typeof fetch, basligiAl: () => string | null = portalBasligi): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
      const p = basligiAl();
      if (p && url.includes('/rest/v1/') && !BASLIKSIZ.test(url)) {
        const headers = new Headers(init?.headers || (typeof input === 'object' && 'headers' in input ? (input as Request).headers : undefined));
        headers.set('x-portal', p);
        return typeof input === 'object' && !(input instanceof URL) && !init
          ? temel(new Request(input as Request, { headers }))
          : temel(input, { ...init, headers });
      }
    } catch {
      /* başlık eklenemezse istek eskisi gibi gider */
    }
    return temel(input, init);
  }) as typeof fetch;
}
