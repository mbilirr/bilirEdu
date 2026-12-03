// ============================================================================
// Aşama 473: SEÇİLİ PORTAL, VERİTABANINA BAŞLIKLA BİLDİRİLİR.
//  Kurumda birden çok görevi olan kişi portal seçer (idare, rehberlik, ölçme, öğretmen, etüt). Eskiden seçim yalnız ekranı
//  daraltıyordu; veritabanı kişinin TÜM rolleriyle cevap veriyordu (öğretmen portalında bile müdür gibi bütün kurum).
//  Şimdi her veri isteğine `x-portal` başlığı eklenir; veritabanı (sql/473) rolleri o portalın rolleriyle KESER.
//  Başlık yalnızca DARALTIR: kişi başlığı değiştirse de hiçbir zaman gerçek rollerinden fazlasını alamaz.
//  Başlıksız istek (tek görevli kişi, kurum yöneticisi portalı, sistem sahibi) eskisi gibi çalışır.
// Aşama 500: PORTAL DEĞİŞİNCE ESKİ GÖRÜNÜMLE BAŞLAMIŞ OKUMALAR İPTAL EDİLİR.
//  Sayfa açılırken başlayan büyük (idare görünümlü) okuma bitmeden portal değişirse, yeni eşitleme onun bitmesini bekliyordu
//  ve bitince eski görünümün (bütün kurumun etütleri) verisi ekrana düşüyordu (≈30 sn). Artık portal değiştiği an, eski
//  portalla başlamış OKUMA (GET) istekleri iptal edilir; yazma (POST/PATCH/DELETE) ve işlev (rpc) çağrılarına dokunulmaz.
// ============================================================================
import { loadPortalSecim } from '../services/kurumTanimlari';

/** Veritabanının tanıdığı portallar (kurum yöneticisi portalı = tam görünüm: başlık gönderilmez) */
const BASLIKLI_PORTALLAR = ['idare', 'rehberlik', 'olcme', 'ogretmen', 'etut'] as const;

/** Rolleri okuyan kimlik / yetki KEŞFİ istekleri başlıksız gider: portal listesi kişinin gerçek rollerinden çıkar.
 *  Aşama 473c: my_kurum_state (logosuz, dakikada bir yoklanan hafif okuma) da my_kurum() ile aynı bilgiyi döndürür; başlıklı gidince
 *  roller portala göre kesilip geliyor, portal listesi tek göreve düşüyor ve kişi portal değiştiremiyordu. Daraltmayı ekran yapar (portalUygula). */
const BASLIKSIZ = /\/rest\/v1\/rpc\/(my_kurum|my_kurum_state|student_my_kurum)(\?|$)/;

/** Bu sekmedeki portal seçimi (yoksa ya da başlıksız portalsa null) */
export function portalBasligi(oku: () => { p: string } | null = loadPortalSecim): string | null {
  try {
    const s = oku();
    return s && (BASLIKLI_PORTALLAR as readonly string[]).includes(s.p) ? s.p : null;
  } catch {
    return null;
  }
}

// Aşama 500: uçuştaki okuma istekleri (hangi portalla başladığı + iptal düğmesi)
interface UcustakiOkuma {
  p: string | null;
  ac: AbortController;
}
const ucustakiOkumalar = new Set<UcustakiOkuma>();

/** Portal değişti: farklı portalla başlamış uçuştaki OKUMA istekleri iptal edilir. İptal edilen sayısı döner.
 *  İptal edilen istek hata olarak döner; eşitleme kodu bunu "bağlantı sorunu" gibi geçer ve yeni portalla yeniden okur. */
export function portalOkumalariniBirak(simdiki: string | null = portalBasligi()): number {
  let n = 0;
  for (const u of Array.from(ucustakiOkumalar)) {
    if (u.p === simdiki) continue;
    ucustakiOkumalar.delete(u);
    try {
      u.ac.abort();
    } catch {
      /* iptal edilemezse istek kendi hâlinde biter */
    }
    n++;
  }
  return n;
}

/** fetch sarmalayıcı: veri isteklerine portal başlığını ekler (kimlik / yetki keşfi istekleri hariç) */
export function portalFetchYap(temel: typeof fetch, basligiAl: () => string | null = portalBasligi): typeof fetch {
  let sonP: string | null | undefined; // Aşama 500: bu sarmalayıcıdan geçen son veri isteğinin portalı
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
      if (url.includes('/rest/v1/') && !BASLIKSIZ.test(url)) {
        const p = basligiAl();
        // Aşama 500: portal bu istekle birlikte değiştiyse (başka kod yolu iptali çağırmamış olsa da) eski okumalar bırakılır
        if (sonP !== undefined && sonP !== p) portalOkumalariniBirak(p);
        sonP = p;
        const request = typeof input === 'object' && !(input instanceof URL) ? (input as Request) : null;
        const yontem = String(init?.method || request?.method || 'GET').toUpperCase();
        const okuma = (yontem === 'GET' || yontem === 'HEAD') && !url.includes('/rest/v1/rpc/');
        const headers = new Headers(init?.headers || request?.headers);
        if (p) headers.set('x-portal', p);
        if (!p && !okuma) return temel(input, init); // başlıksız yazma: eskisi gibi
        if (!okuma) {
          return request && !init ? temel(new Request(request, { headers })) : temel(input, { ...init, headers });
        }
        // Okuma: iptal edilebilir sarmalayıcı (çağıranın kendi iptal sinyali de korunur)
        const ac = new AbortController();
        const disSinyal = init?.signal || request?.signal || null;
        if (disSinyal) {
          if (disSinyal.aborted) ac.abort();
          else disSinyal.addEventListener('abort', () => ac.abort(), { once: true });
        }
        const kayit: UcustakiOkuma = { p, ac };
        ucustakiOkumalar.add(kayit);
        const bitir = () => {
          ucustakiOkumalar.delete(kayit);
        };
        const sonuc = request && !init
          ? temel(new Request(request, p ? { headers, signal: ac.signal } : { signal: ac.signal }))
          : temel(input, { ...init, ...(p ? { headers } : {}), signal: ac.signal });
        return sonuc.then(
          (r) => {
            bitir();
            return r;
          },
          (e) => {
            bitir();
            throw e;
          }
        );
      }
    } catch {
      /* başlık eklenemezse istek eskisi gibi gider */
    }
    return temel(input, init);
  }) as typeof fetch;
}
