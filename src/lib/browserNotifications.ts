import { bildirimMetni } from './bildirimAdi'; // Aşama 746
import { supabase } from './supabase';
// Browser Push / Web Notification API helper with Audio Chime

export async function requestBrowserNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission === 'granted') {
    return true;
  }

  if (Notification.permission !== 'denied') {
    try {
      const permission = await Notification.requestPermission();
      return permission === 'granted';
    } catch {
      return false;
    }
  }

  return false;
}

export function playNotificationChime(): void {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    
    // Play two subtle pleasant bell tones (e.g. E5 -> B5)
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, ctx.currentTime); // E5
    osc1.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(1318.5, ctx.currentTime + 0.08); // E6

    gainNode.gain.setValueAtTime(0.01, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.15, ctx.currentTime + 0.05);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);

    osc1.connect(gainNode);
    osc2.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc1.start(ctx.currentTime);
    osc2.start(ctx.currentTime + 0.08);
    osc1.stop(ctx.currentTime + 0.6);
    osc2.stop(ctx.currentTime + 0.6);
  } catch {
    // Audio might be blocked by browser autoplay policy if not triggered by user interaction
  }
}

export function sendBrowserNotification(title: string, body: string, iconUrl?: string): void {
  // Always play gentle chime
  playNotificationChime();

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      // Aşama 99: bilgisayarda bildirim kendiliğinden birkaç saniyede kaybolmaz, 15 sn ekranda kalır
      // Aşama 746: ilk satır kurumun bildirim adı, eski başlık ve metin altında (sunucu bildirimleriyle aynı biçim)
      void benimBildirimAdim().then((ad) => {
        const m = bildirimMetni(title, body, ad);
        try {
          const n = new Notification(m.title, {
            body: m.body,
            icon: iconUrl || '/favicon.svg',
            badge: iconUrl,
            requireInteraction: true,
          });
          window.setTimeout(() => n.close(), 15000);
        } catch (err) {
          console.warn('Could not display native notification:', err);
        }
      });
    } catch (err) {
      console.warn('Could not display native notification:', err);
    }
  }
}

// Aşama 746: oturumdaki kişinin kurumunun bildirim adı (sunucu kuralı kurum_bildirim_adi)
let onbellek: Promise<string> | null = null;
/** Oturumdaki kişinin kurumunun bildirim adı (kurum değişince sayfa yenilenir; okunamazsa '' = eski biçim) */
export function benimBildirimAdim(): Promise<string> {
  // Ana pakete kurumSettings çekilmesin diye RPC burada doğrudan çağrılır (kural aynı: kurum_bildirim_adi)
  if (!onbellek) {
    onbellek = Promise.resolve(supabase.rpc('kurum_bildirim_adi', { p_kurum: null }))
      .then(({ data, error }) => (error ? '' : String((Array.isArray(data) ? data[0] : data)?.gorunen || '')))
      .catch(() => '');
  }
  return onbellek;
}
/** Ayar kaydedilince bu cihazda da hemen yeni ad kullanılsın */
export function bildirimAdiYenile(): void {
  onbellek = null;
}
