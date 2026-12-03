// ============================================================================
// Aşama 481: Haftam › Derste açıkken ekranın kararmaması (Screen Wake Lock API; Chrome/Edge 84+, Firefox 126+, Safari 16.4+).
// Tarayıcı reddederse ya da desteklemezse sessizce geçer. Sekme gizlenince kilit düşer; sekmeye dönünce yeniden istenir.
// ============================================================================
import { useEffect } from 'react';

interface UyanikKilit {
  release: () => Promise<void>;
}
type KilitNavigator = Navigator & { wakeLock?: { request: (tur: 'screen') => Promise<UyanikKilit> } };

export function useEkranUyanik(acik = true) {
  useEffect(() => {
    const nav = navigator as KilitNavigator;
    if (!acik || !nav.wakeLock) return;
    let kilit: UyanikKilit | null = null;
    let bitti = false;
    const iste = async () => {
      if (bitti || document.visibilityState !== 'visible') return;
      try {
        kilit = await nav.wakeLock!.request('screen');
        if (bitti) void kilit.release().catch(() => undefined);
      } catch {
        /* düşük pil ya da izin yok: ekran normal davranır */
      }
    };
    const gorunur = () => {
      if (document.visibilityState === 'visible') void iste();
    };
    void iste();
    document.addEventListener('visibilitychange', gorunur);
    return () => {
      bitti = true;
      document.removeEventListener('visibilitychange', gorunur);
      void kilit?.release().catch(() => undefined);
    };
  }, [acik]);
}
