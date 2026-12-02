// ============================================================================
// Aşama 472: SAYFA ÇEVİRME SESİ — dosya yok, tarayıcıda üretilir (Web Audio). İndirme 0 bayt, telifsiz.
// Kâğıt hışırtısı: kısa gürültü patlaması, iki bant süzgeç (kâğıdın "fıs"ı + yere yatışın "tap"ı), hızlı sönüş.
// Ses yalnız sayfa yatınca bir kez çalar (sürüklerken değil); tercih bu cihazda hatırlanır.
// ============================================================================

const ANAHTAR = 'edu_kitap_ses';
let baglam: AudioContext | null = null;
let tampon: AudioBuffer | null = null;

export function sesAcikMi(): boolean {
  try {
    return window.localStorage.getItem(ANAHTAR) !== '0';
  } catch {
    return true;
  }
}
export function sesAyarla(acik: boolean) {
  try {
    window.localStorage.setItem(ANAHTAR, acik ? '1' : '0');
  } catch {
    /* depolama kapalı: yalnız bu açılışta geçerli */
  }
}

function hisirti(ctx: AudioContext): AudioBuffer {
  const sure = 0.34;
  const n = Math.floor(ctx.sampleRate * sure);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const v = b.getChannelData(0);
  let son = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // önce yükselen sürtünme, sonra hızlı sönüş; aralara küçük çıtırtılar
    const zarf = t < 0.18 ? Math.pow(t / 0.18, 1.6) : Math.pow(1 - (t - 0.18) / 0.82, 3.2);
    const citirti = Math.random() < 0.012 ? 2.2 : 1;
    son = son * 0.55 + (Math.random() * 2 - 1) * 0.45; // biraz yumuşatılmış gürültü
    v[i] = son * zarf * citirti * 0.9;
  }
  return b;
}

/** Sayfa yatınca bir kez çalar. Ses kapalıysa ya da tarayıcı desteklemiyorsa sessizce geçer. */
export function sayfaSesiCal() {
  if (!sesAcikMi()) return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    baglam ??= new AC();
    if (baglam.state === 'suspended') void baglam.resume();
    tampon ??= hisirti(baglam);
    const ctx = baglam;
    const kaynak = ctx.createBufferSource();
    kaynak.buffer = tampon;
    kaynak.playbackRate.value = 0.92 + Math.random() * 0.16; // her çevirme biraz farklı
    const fis = ctx.createBiquadFilter();
    fis.type = 'bandpass';
    fis.frequency.value = 2600;
    fis.Q.value = 0.7;
    const tap = ctx.createBiquadFilter();
    tap.type = 'lowpass';
    tap.frequency.value = 520;
    const ince = ctx.createGain();
    ince.gain.value = 0.55;
    const kalin = ctx.createGain();
    kalin.gain.value = 0.35;
    const cikis = ctx.createGain();
    cikis.gain.value = 0.5;
    kaynak.connect(fis).connect(ince).connect(cikis);
    kaynak.connect(tap).connect(kalin).connect(cikis);
    cikis.connect(ctx.destination);
    kaynak.start();
  } catch {
    /* ses çalınamazsa okuma sürer */
  }
}
