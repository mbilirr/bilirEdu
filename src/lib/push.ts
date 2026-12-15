import { supabase } from './supabase';

// ============================================================================
// TELEFON BİLDİRİMLERİ — tarayıcı tarafı (Aşama 34)
// Kullanıcı "Bildirimleri aç" dediğinde: izin istenir → /sw.js kaydedilir → tarayıcıdan bildirim adresi alınır →
// sunucuya (/api/push) bu cihazın oturumdaki kullanıcıya bağlanması bildirilir.
// Uygulama kaydı yaptıktan sonra notifyPush(...) ile "ne oldu" bilgisini gönderir; alıcıları sunucu bulur.
// ============================================================================

export type PushState =
  | 'unsupported' // tarayıcı bildirimi desteklemiyor
  | 'ios-install' // iPhone/iPad: önce Safari > Paylaş > Ana Ekrana Ekle gerekiyor
  | 'not-configured' // sunucuda anahtarlar henüz tanımlı değil
  | 'denied' // kullanıcı izin vermedi (telefon ayarlarından açılmalı)
  | 'off' // destekleniyor, bu cihazda kapalı
  | 'on'; // bu cihazda açık

export type PushEvent = 'homework-created' | 'homework-due-changed' | 'announcement' | 'message-reply' | 'message-new' | 'praise' | 'oyun-yeni' | 'veli-toplanti-bitti' | 'kocluk-yanit' | 'kocluk-ilerleme'; // Aşama 714: homework-due-changed · Aşama 385: oyun-yeni · 509: kocluk-yanit · 620: kocluk-ilerleme

const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1));
const isStandalone = () =>
  typeof window !== 'undefined' &&
  ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || (navigator as any).standalone === true);

/** Aşama 461: izin kapalıyken cihaza göre ne yapılacağı (eskiden bilgisayarda da "Telefon ayarlarından" yazıyordu) */
export function izinKapaliYazi(): string {
  if (isIos()) return 'Bu cihazda bildirim izni kapalı. iPhone’da Ayarlar › Bildirimler › biliredu’dan izin verip uygulamayı yeniden açın.';
  if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent))
    return 'Bu cihazda bildirim izni kapalı. Adres çubuğundaki simgeye dokunup Bildirimler’e izin verin (ya da Ayarlar › Uygulamalar › tarayıcı › Bildirimler), sonra sayfayı yenileyin.';
  return 'Bu tarayıcıda bildirim izni kapalı. Adres çubuğunun solundaki simgeye tıklayıp Bildirimler’i “İzin ver” yapın, sonra sayfayı yenileyin.';
}

const supported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function accessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  } catch {
    return null;
  }
}

async function post(body: Record<string, any>): Promise<any> {
  const token = await accessToken();
  if (!token) return { ok: false, error: 'Oturum bulunamadı.' };
  try {
    const r = await fetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return await r.json().catch(() => ({ ok: false }));
  } catch {
    return { ok: false, error: 'Bağlantı sorunu.' };
  }
}

let keyCache: { configured: boolean; publicKey: string | null } | null = null;
async function serverKey(): Promise<{ configured: boolean; publicKey: string | null }> {
  if (keyCache) return keyCache;
  try {
    const r = await fetch('/api/push?action=key', { cache: 'no-store' });
    const j = await r.json();
    keyCache = { configured: !!(j && j.configured && j.publicKey), publicKey: (j && j.publicKey) || null };
  } catch {
    keyCache = { configured: false, publicKey: null };
  }
  return keyCache;
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return existing;
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

/** Bu cihazdaki bildirim durumu */
export async function getPushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return 'ios-install';
  if (!supported()) return 'unsupported';
  const key = await serverKey();
  if (!key.configured) return 'not-configured';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

/** Bildirimleri aç (kullanıcı düğmeye bastığında çağrılmalı: tarayıcı izni yalnızca dokunuşla ister) */
export async function enablePush(): Promise<{ ok: boolean; error?: string }> {
  if (!supported()) return { ok: false, error: 'Bu tarayıcı bildirimleri desteklemiyor.' };
  const key = await serverKey();
  if (!key.configured || !key.publicKey) return { ok: false, error: 'Bildirimler sunucuda henüz ayarlanmamış.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, error: 'Bildirim izni verilmedi.' };
  try {
    const reg = await registration();
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key.publicKey).buffer as ArrayBuffer });
    }
    const r = await post({ action: 'subscribe', subscription: sub.toJSON() });
    esitleme = null; // Aşama 461: sonraki pushEsitle güncel durumu okur
    return r && r.ok ? { ok: true } : { ok: false, error: (r && r.error) || 'Abonelik kaydedilemedi.' };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Bildirim açılamadı.' };
  }
}

/**
 * Aşama 461: elle çıkışta cihaz yalnız SUNUCUDA hesaptan ayrılır (çıkan kişiye bildirim gitmez). Tarayıcı aboneliği
 * silinmez: eskiden siliniyordu, her çıkıştan sonra "Bildirimleri aç" yeniden soruluyordu. Sonraki girişte
 * pushEsitle cihazı giren hesaba bağlar.
 */
export async function pushHesaptanAyir(): Promise<void> {
  esitleme = null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (!sub) return;
    const r = await post({ action: 'unsubscribe', endpoint: sub.endpoint });
    if (!r || !r.ok) await sub.unsubscribe(); // sunucuya ulaşılamadı: ortak cihazda bildirim sürmesin diye eski yol
  } catch {
    /* sessizce geç */
  }
}

/**
 * Aşama 461: cihazı OTURUMDAKİ kullanıcıya bağlar ve son durumu verir (girişte bir kez; kartlar aynı sonucu bekler).
 * İzin verilmiş ama tarayıcı aboneliği yoksa (tarayıcı yeniledi / sildi, eski sürüm çıkışta sildi) izin sormadan yeniden
 * abone olur. İzin kalktıysa ('default' / 'denied') sessiz yol yoktur: kart sorar.
 */
let esitleme: { uid: string; p: Promise<PushState> } | null = null;
export async function pushEsitle(): Promise<PushState> {
  let uid = '';
  try {
    uid = (await supabase.auth.getSession()).data.session?.user?.id || '';
  } catch {
    /* oturum okunamadı */
  }
  if (!esitleme || esitleme.uid !== uid) esitleme = { uid, p: esitleCalistir(!!uid) };
  return esitleme.p;
}
async function esitleCalistir(oturum: boolean): Promise<PushState> {
  const st = await getPushState();
  if (!oturum || !(st === 'on' || (st === 'off' && Notification.permission === 'granted'))) return st;
  try {
    const reg = await registration();
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const key = await serverKey();
      if (!key.publicKey) return st;
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key.publicKey).buffer as ArrayBuffer });
    }
    const r = await post({ action: 'subscribe', subscription: sub.toJSON() });
    return r && r.ok ? 'on' : st;
  } catch {
    return st; // örn. tarayıcı sessiz aboneliğe izin vermedi: kart "Bildirimleri aç" der
  }
}

/** Deneme bildirimi (bu kullanıcının bütün cihazlarına) */
export async function testPush(): Promise<{ ok: boolean; error?: string }> {
  const r = await post({ action: 'test' });
  return r && r.ok ? { ok: true } : { ok: false, error: (r && r.error) || 'Deneme bildirimi gönderilemedi.' };
}

/** Anlık bildirim isteği (kayıt BAŞARIYLA yapıldıktan sonra çağrılır; hata kullanıcıya gösterilmez) */
export function notifyPush(event: PushEvent, payload: Record<string, string>): void {
  void post({ action: 'notify', event, ...payload }).catch(() => undefined);
}

/** Aşama 717 (B14-02): bildirim kutusu için; sunucuya hiç ulaşılamadıysa ya da sunucu geçici hata verdiyse gecici: true */
export async function notifyPushSonuc(event: PushEvent, payload: Record<string, string>): Promise<{ ok: boolean; gecici: boolean }> {
  const token = await accessToken();
  if (!token) return { ok: false, gecici: true };
  try {
    const r = await fetch('/api/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'notify', event, ...payload }),
    });
    return { ok: r.ok, gecici: r.status >= 500 || r.status === 429 };
  } catch {
    return { ok: false, gecici: true };
  }
}

/** Aşama 652: vekil yazılınca vekil öğretmene telefon bildirimi (kayıttan sonra; hata kullanıcıya gösterilmez) */
export function vekilBildir(classId: string, tarih: string, sira: number): void {
  void post({ action: 'vekil-bildir', classId, tarih, sira }).catch(() => undefined);
}

/** Aşama 655: Yayımla'dan sonra programı değişen sınıfların öğrencilerine bildirim (sessiz; hedefi sunucu SQL'den alır) */
export function programBildir(classIds: string[]): void {
  if (!classIds.length) return;
  void post({ action: 'program-bildir', classIds: classIds.slice(0, 300) }).catch(() => undefined);
}

/** Aşama 230: idare › geciken ders satırındaki "Hatırlat" (dersin öğretmenine telefon bildirimi; ders başına günde bir kez) */
export async function dersHatirlat(classId: string, tarih: string, sira: number): Promise<{ ok: boolean; message?: string; error?: string }> {
  const r = await post({ action: 'ders-hatirlat', classId, tarih, sira });
  if (r && r.ok) return { ok: true, message: r.message || 'Hatırlatıldı.' };
  return { ok: false, error: (r && r.error) || 'Hatırlatılamadı.' };
}
