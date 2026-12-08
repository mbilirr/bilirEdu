// ============================================================================
// Aşama 636: BİLDİRİME DOKUNUNCA İLGİLİ BÖLÜM AÇILIR (telefon ve bilgisayar).
//  Kök neden: bildirim çalışanı (public/sw.js) açık uygulamayı clients.navigate ile yönlendiriyordu. iPhone'da
//  (ana ekran uygulaması) ve kontrol edilmeyen sekmede bu sessizce çalışmıyor; uygulama yalnız öne geliyor ve
//  son kalınan sayfada kalıyordu. Artık çalışan hedefi uygulamaya mesajla iletir, uygulama sayfayı YENİDEN
//  YÜKLEMEDEN (veri yeniden inmez) bölümü, alt sayfayı ve kaydı açar.
//  Uygulama kapalıysa çalışan uygulamayı hedef adresle açar; iPhone adresi kaybederse hedef kısa süre önbellekte
//  bekler ve açılışta buradan okunur (60 sn).
// ============================================================================
import { altSayfaIste } from './useHistoryState';
import { setQuickFocus } from './quickFocus';
import { bildirimAcCoz } from './bildirimAdres';

/** Navbar: "E-posta alıcıya ulaşmadı" bildirimi (Giden e-postalar, Ulaşmayan süzgeci) açıkken de çalışsın */
export const GIDEN_ULASMADI_OLAYI = 'edu-giden-ulasmadi';
const HEDEF_ONBELLEK = 'biliredu-bildirim-hedef'; // public/sw.js ile aynı ad
const HEDEF_ANAHTAR = '/__bildirim-hedef';
const HEDEF_OMRU_MS = 60_000;

function acUygula(ham: string | null): void {
  const ac = bildirimAcCoz(ham);
  for (const [k, v] of ac.ui) altSayfaIste(k, v);
  if (ac.odak) setQuickFocus(ac.odak.type, ac.odak.id, '');
}

/** Bildirim adresini açık uygulamada uygular: önce alt sayfa/odak (sayfa açılınca okunur), sonra bölüm */
export function bildirimHedefiAc(adres: string): void {
  let u: URL;
  try {
    u = new URL(adres, window.location.origin);
  } catch {
    return;
  }
  if (u.origin !== window.location.origin) return;
  acUygula(u.searchParams.get('ac'));
  if (u.searchParams.get('giden') === 'ulasmadi') window.dispatchEvent(new Event(GIDEN_ULASMADI_OLAYI));
  if (u.hash && u.hash !== window.location.hash) {
    window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${u.hash}`);
    window.dispatchEvent(new PopStateEvent('popstate')); // App (öğretmen bölümü) ve öğrenci portalı adresten okur
  }
}

async function bekleyenHedef(ilkAdres: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const c = await caches.open(HEDEF_ONBELLEK);
    const r = await c.match(HEDEF_ANAHTAR);
    if (!r) return;
    await c.delete(HEDEF_ANAHTAR);
    const v = await r.json();
    if (!v || typeof v.url !== 'string' || !(Date.now() - Number(v.at) < HEDEF_OMRU_MS)) return;
    if (new URL(v.url, window.location.origin).href === ilkAdres) return; // uygulama zaten bu adresle açıldı
    bildirimHedefiAc(v.url);
  } catch {
    /* önbellek yoksa adres yeterli */
  }
}

/** Oturum açıkken çağrılır: açılış adresindeki ?ac, çalışanın mesajı ve bekleyen hedef. Dinleyiciyi kaldıran işlev döner. */
export function bildirimHedefiBaslat(): () => void {
  const ilkAdres = window.location.href;
  const q = new URLSearchParams(window.location.search);
  const ac = q.get('ac');
  if (ac !== null) {
    q.delete('ac');
    const kalan = q.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${kalan ? `?${kalan}` : ''}${window.location.hash}`);
    acUygula(ac);
  }
  void bekleyenHedef(ilkAdres);
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  if (!sw) return () => {};
  const onMesaj = (e: MessageEvent) => {
    const d = e.data;
    if (d && d.tip === 'bildirim-hedef' && typeof d.url === 'string') bildirimHedefiAc(d.url);
  };
  sw.addEventListener('message', onMesaj);
  try {
    sw.startMessages();
  } catch {
    /* eski tarayıcı: mesajlar sayfa yüklenince kendiliğinden başlar */
  }
  return () => sw.removeEventListener('message', onMesaj);
}
