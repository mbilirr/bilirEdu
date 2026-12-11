// ============================================================================
// Aşama 636: BİLDİRİME DOKUNUNCA İLGİLİ BÖLÜM AÇILIR (telefon ve bilgisayar).
//  Kök neden: bildirim çalışanı (public/sw.js) açık uygulamayı clients.navigate ile yönlendiriyordu. iPhone'da
//  (ana ekran uygulaması) ve kontrol edilmeyen sekmede bu sessizce çalışmıyor; uygulama yalnız öne geliyor ve
//  son kalınan sayfada kalıyordu. Artık çalışan hedefi uygulamaya mesajla iletir, uygulama sayfayı YENİDEN
//  YÜKLEMEDEN (veri yeniden inmez) bölümü, alt sayfayı ve kaydı açar.
//  Uygulama kapalıysa çalışan uygulamayı hedef adresle açar; iPhone adresi kaybederse hedef kısa süre önbellekte
//  bekler ve açılışta buradan okunur (60 sn).
// Aşama 686: (1) "… soru girdi" bildirimi öğrencinin Soru Takibi sayfasını açar (koç öğrenciyi orada göremiyorsa
//  koçluk dosyasının Soru sekmesi). (2) iPhone'da arka plandaki uygulamaya çalışanın mesajı ulaşmayabiliyordu
//  (uygulama yalnız öne geliyor, bölüm açılmıyordu): çalışan hedefi her durumda önbelleğe de yazar; uygulama öne
//  gelince (visibilitychange) bekleyen hedefi okur. Mesaj da gelirse aynı hedef iki kez uygulanmaz (at damgası).
// ============================================================================
import { altSayfaIste } from './useHistoryState';
import { bekletQuickFocus, setQuickFocus } from './quickFocus';
import { bildirimAcCoz, soruHedefSec, type BildirimSoru } from './bildirimAdres';
import { dataService } from '../services/dataService';

/** Navbar: "E-posta alıcıya ulaşmadı" bildirimi (Giden e-postalar, Ulaşmayan süzgeci) açıkken de çalışsın */
export const GIDEN_ULASMADI_OLAYI = 'edu-giden-ulasmadi';
const HEDEF_ONBELLEK = 'biliredu-bildirim-hedef'; // public/sw.js ile aynı ad
const HEDEF_ANAHTAR = '/__bildirim-hedef';
const HEDEF_OMRU_MS = 60_000;

function bolumeGit(hash: string): void {
  if (!hash || hash === window.location.hash) return;
  window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
  window.dispatchEvent(new PopStateEvent('popstate')); // App (öğretmen bölümü) ve öğrenci portalı adresten okur
}

// Aşama 686: Soru Takibi'nde öğrenci (yoksa koçluk dosyasının Soru sekmesi). Öğrenci listesi henüz yoksa (cihazda
// kayıt yok, ilk eşitleme sürüyor) gelene kadar en çok 8 sn beklenir; gelmezse koçluk dosyası açılır.
const SORU_BEKLEME_MS = 8000;
let soruBeklemeBitir: (() => void) | null = null;
function soruTakibiAc(h: BildirimSoru): void {
  soruBeklemeBitir?.();
  const uygula = (karar: 'soru' | 'kocluk') => {
    if (karar === 'soru') {
      // useSoruTakibi (Aşama 28) sınıfı ve öğrenciyi seçer; sayfa açıksa olayla, değilse açılınca
      const hedef = '#/teacher/question_tracking';
      if (window.location.hash === hedef) setQuickFocus('student', h.o, '');
      else bekletQuickFocus('student', h.o, '');
      bolumeGit(hedef);
      return;
    }
    altSayfaIste('students.tab', 'kocluk');
    if (h.g) altSayfaIste('kocluk.ogrenci', { g: h.g, o: h.o, s: 'soru' });
    bolumeGit('#/teacher/students');
  };
  const sec = () => soruHedefSec(dataService.canUseTab('question_tracking'), dataService.getStudents(), h.o);
  const ilk = sec();
  if (ilk) return uygula(ilk);
  let bitti = false;
  const bitir = () => {
    if (bitti) return;
    bitti = true;
    clearTimeout(sure);
    birak();
    if (soruBeklemeBitir === bitir) soruBeklemeBitir = null;
  };
  const birak = dataService.subscribe(() => {
    const k = sec();
    if (!k) return;
    bitir();
    uygula(k);
  });
  const sure = setTimeout(() => {
    bitir();
    uygula('kocluk');
  }, SORU_BEKLEME_MS);
  soruBeklemeBitir = bitir;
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
  const ac = bildirimAcCoz(u.searchParams.get('ac'));
  if (ac.soru) return soruTakibiAc(ac.soru); // Aşama 686: bölümü kendisi seçer
  for (const [k, v] of ac.ui) altSayfaIste(k, v);
  if (ac.odak) setQuickFocus(ac.odak.type, ac.odak.id, '');
  if (u.searchParams.get('giden') === 'ulasmadi') window.dispatchEvent(new Event(GIDEN_ULASMADI_OLAYI));
  if (u.hash) bolumeGit(u.hash);
}

// Aşama 686: aynı dokunuş hem mesajla hem önbellekten gelebilir; damgası uygulanmış hedef tekrar açılmaz
let sonDamga = 0;
function damgaliAc(url: string, at: unknown): void {
  const d = Number(at) || 0;
  if (d && d === sonDamga) return;
  if (d) sonDamga = d;
  bildirimHedefiAc(url);
}

async function bekleyenHedef(ilkAdres: string | null): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const c = await caches.open(HEDEF_ONBELLEK);
    const r = await c.match(HEDEF_ANAHTAR);
    if (!r) return;
    await c.delete(HEDEF_ANAHTAR);
    const v = await r.json();
    if (!v || typeof v.url !== 'string' || !(Date.now() - Number(v.at) < HEDEF_OMRU_MS)) return;
    if (ilkAdres && new URL(v.url, window.location.origin).href === ilkAdres) return; // uygulama zaten bu adresle açıldı
    damgaliAc(v.url, v.at);
  } catch {
    /* önbellek yoksa adres yeterli */
  }
}

async function onbellekSil(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await (await caches.open(HEDEF_ONBELLEK)).delete(HEDEF_ANAHTAR);
  } catch {
    /* sorun değil */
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
    bildirimHedefiAc(`${window.location.pathname}?ac=${encodeURIComponent(ac)}${window.location.hash}`);
  }
  void bekleyenHedef(ilkAdres);
  // Aşama 686: uygulama öne gelince çalışanın önbelleğe yazdığı hedef (iPhone'da mesaj ulaşmadıysa)
  const onGorunur = () => {
    if (document.visibilityState === 'visible') void bekleyenHedef(null);
  };
  document.addEventListener('visibilitychange', onGorunur);
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  if (!sw) return () => document.removeEventListener('visibilitychange', onGorunur);
  const onMesaj = (e: MessageEvent) => {
    const d = e.data;
    if (d && d.tip === 'bildirim-hedef' && typeof d.url === 'string') {
      void onbellekSil();
      damgaliAc(d.url, d.at);
    }
  };
  sw.addEventListener('message', onMesaj);
  try {
    sw.startMessages();
  } catch {
    /* eski tarayıcı: mesajlar sayfa yüklenince kendiliğinden başlar */
  }
  return () => {
    sw.removeEventListener('message', onMesaj);
    document.removeEventListener('visibilitychange', onGorunur);
    soruBeklemeBitir?.();
  };
}
