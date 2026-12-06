// ============================================================================
// Parmak izi / yüz tanıma ile giriş (WebAuthn + PRF)
//
// Nasıl çalışır?
//  1. Kullanıcı bir kez kullanıcı adı + şifresiyle girer ve "Parmak izi ile girişi aç" der.
//  2. Cihazın kendi doğrulayıcısında (Android parmak izi, iPhone Face ID / Touch ID,
//     Windows Hello, Mac Touch ID) bu siteye özel bir "geçiş anahtarı" oluşturulur.
//  3. Geçiş anahtarının PRF eklentisinden gelen gizli değerle şifre AES-GCM ile şifrelenir
//     ve YALNIZCA bu cihazın tarayıcısında saklanır. Gizli değer parmak izi doğrulanmadan
//     elde edilemez; sunucuya / Supabase'e hiçbir şey gönderilmez, veritabanı değişikliği gerekmez.
//  4. Sonraki girişlerde parmak izi okutulunca şifre çözülür ve normal giriş yapılır.
//
// Not: Şifre değişirse kayıtlı parmak izi girişi çalışmaz; kullanıcı bir kez şifreyle girip yeniden açar.
// Aşama 441: Android'de anahtar oluşturulduktan HEMEN sonra (dokunuşsuz) istenen ikinci doğrulama reddediliyordu
// ("Tekrar deneyin"; kayıt saklanmıyordu). Gizli değer kayıtta gelmezse ikinci doğrulama AYRI bir dokunuşla istenir
// (BiometricIkinciAdim); reddedilirse bir kez kısa beklemeyle yeniden denenir. Anahtarın taşıma yolları kaydedilir.
// PRF desteklemeyen eski tarayıcılarda özellik görünmez (güvenli olmayan yedek yöntem kullanılmaz).
// Aşama 550 (Android / iOS / Windows denetimi):
//  - Anahtarın kullanıcı kimliği artık hesaptan türetilir (rastgele değil): parmak izi yeniden açılınca (şifre değişti,
//    iPhone Safari 7 gün kullanılmayınca site verisini sildi vb.) cihazda YENİ bir geçiş anahtarı birikmez, eskisinin
//    yerine yazılır (iCloud Anahtar Zinciri, Google Şifre Yöneticisi, Windows Hello).
//  - "Parmak izini kaldır" ve yarım kalan kayıt, destekleyen tarayıcıda (Chrome 132+, Safari 26+) anahtarı cihazdan da
//    siler (Signal API); desteklemeyende yalnız bu sitedeki kayıt silinir (eskisi gibi).
//  - Tarayıcı PRF desteğini önceden söylüyorsa (getClientCapabilities) desteklemeyen tarayıcıda (ör. Android Firefox)
//    seçenek hiç gösterilmez; eskiden anahtar oluşturulup sonra "desteklemiyor" deniyordu.
//  - Kayıt, düğmeye basılır basılmaz başlar (araya bekleme girmez): iPhone Safari dokunuşla başlamayan isteği reddediyordu.
// ============================================================================

export type BiometricRole = 'teacher' | 'student';

export interface BiometricProfile {
  v: 1;
  role: BiometricRole;
  identifier: string; // giriş adı (öğretmen kullanıcı adı / öğrenci numarası)
  name: string; // ekranda gösterilecek ad
  credentialId: string; // base64url
  salt: string; // base64url (PRF girdisi)
  iv: string; // base64url
  cipher: string; // base64url (şifrelenmiş şifre)
  createdAt: string;
  transports?: string[]; // Aşama 441: anahtarın taşıma yolları (yoksa 'internal')
}

/** Aşama 441: anahtar oluşturuldu, gizli değer için ikinci doğrulama ayrı dokunuşla istenecek */
export class BiometricIkinciAdim extends Error {
  constructor(public readonly bekleyen: { credentialId: Uint8Array; salt: Uint8Array; transports: string[] }) {
    super('Son adım: parmak izinizi bir kez daha doğrulayın.');
    this.name = 'BiometricIkinciAdim';
  }
}

const STORE_KEY = (role: BiometricRole) => `edu_biometric_login_${role}_v1`;
const RP_NAME = 'biliredu';

// ---------------------------------------------------------------------------- yardımcılar
const toB64u = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64u = (s: string) => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function deriveAesKey(prfOutput: ArrayBuffer, salt: BufferSource): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('edu-biometric-login-v1') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

const friendlyError = (e: any, fallback: string): Error => {
  const name = String(e?.name || '');
  if (name === 'NotAllowedError') return new Error('Parmak izi doğrulaması iptal edildi ya da süresi doldu. Tekrar deneyin.');
  if (name === 'InvalidStateError') return new Error('Bu cihazda bu hesap için zaten bir parmak izi kaydı var. Önce "Parmak izini kaldır" deyip yeniden açın.');
  if (name === 'SecurityError') return new Error('Parmak izi girişi yalnızca güvenli bağlantıda (https) çalışır.');
  if (name === 'NotSupportedError') return new Error('Bu cihaz veya tarayıcı parmak izi ile girişi desteklemiyor. Safari veya Chrome\'un güncel sürümünü deneyin (Firefox desteklemeyebilir).');
  return new Error(e?.message && !/^\w+Error$/.test(e.message) ? e.message : fallback);
};

// ---------------------------------------------------------------------------- destek
/**
 * Cihaz ve tarayıcı parmak izi ile girişe uygun mu? Uygun değilse kullanıcıya gösterilecek nedeni döndürür.
 * (PRF desteği ancak kayıt sırasında kesinleşir.)
 */
export async function getBiometricSupport(): Promise<{ ok: boolean; reason: string }> {
  try {
    if (typeof window === 'undefined') return { ok: false, reason: 'Tarayıcı ortamı bulunamadı.' };
    let inFrame = false;
    try {
      inFrame = window.self !== window.top;
    } catch {
      inFrame = true;
    }
    if (inFrame) {
      return {
        ok: false,
        reason: 'Site bir önizleme penceresi (ör. Google AI Studio önizlemesi) içinde açık. Parmak izi için siteyi kendi adresinde, ayrı bir sekmede açın.',
      };
    }
    if (!window.isSecureContext) {
      return { ok: false, reason: 'Parmak izi yalnızca güvenli bağlantıda (https://… ya da bilgisayarda http://localhost) çalışır.' };
    }
    if (!window.PublicKeyCredential || !navigator.credentials || !crypto?.subtle) {
      return { ok: false, reason: 'Bu tarayıcı parmak izi ile girişi desteklemiyor. Chrome, Edge veya Safari\'nin güncel sürümünü kullanın.' };
    }
    const PKC: any = window.PublicKeyCredential;
    if (typeof PKC.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return { ok: false, reason: 'Bu tarayıcı parmak izi ile girişi desteklemiyor. Chrome, Edge veya Safari\'nin güncel sürümünü kullanın.' };
    }
    // Aşama 550: tarayıcı yetenek listesini veriyorsa ve PRF'yi açıkça desteklemiyorsa seçenek gösterilmez
    if (typeof PKC.getClientCapabilities === 'function') {
      try {
        const caps = await PKC.getClientCapabilities();
        if (caps && caps['extension:prf'] === false) {
          return { ok: false, reason: 'Bu tarayıcı güvenli parmak izi girişini desteklemiyor. Chrome, Edge veya Safari\'nin güncel sürümünü kullanın.' };
        }
      } catch {
        /* liste alınamadı: kayıt sırasında denenir */
      }
    }
    // Bu kontrol bazı tarayıcılarda (ör. Touch ID açık olsa bile) yanlışlıkla "false" dönebiliyor.
    // Bu yüzden artık engellemiyoruz: sonucu sadece deniyoruz, gerçek hata kayıt sırasında gösterilir.
    try {
      await PKC.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      /* yok sayılır */
    }
    return { ok: true, reason: '' };
  } catch {
    return { ok: false, reason: 'Parmak izi desteği denetlenemedi.' };
  }
}

/** Cihazda parmak izi / yüz tanıma doğrulayıcısı var mı? */
export async function isBiometricAvailable(): Promise<boolean> {
  return (await getBiometricSupport()).ok;
}

// ---------------------------------------------------------------------------- saklama
export function getBiometricProfile(role: BiometricRole): BiometricProfile | null {
  try {
    const raw = localStorage.getItem(STORE_KEY(role));
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && p.v === 1 && p.role === role && p.credentialId && p.cipher ? (p as BiometricProfile) : null;
  } catch {
    return null;
  }
}
export function removeBiometricProfile(role: BiometricRole): void {
  const eski = getBiometricProfile(role);
  try {
    localStorage.removeItem(STORE_KEY(role));
  } catch {
    /* tarayıcı depolaması yoksa yapılacak bir şey yok */
  }
  if (eski) anahtariCihazdanSil(eski.credentialId); // Aşama 550
}

/** Aşama 550: kullanılmayan geçiş anahtarını cihazın anahtar yöneticisinden de siler (destekleyen tarayıcıda; sessiz). */
function anahtariCihazdanSil(credentialId: string): void {
  try {
    const PKC: any = typeof window !== 'undefined' ? window.PublicKeyCredential : null;
    if (!credentialId || !PKC || typeof PKC.signalUnknownCredential !== 'function') return;
    void Promise.resolve(PKC.signalUnknownCredential({ rpId: window.location.hostname, credentialId })).catch(() => undefined);
  } catch {
    /* desteklenmiyor: yalnız bu sitedeki kayıt silinmiştir */
  }
}

/** Aşama 550: anahtarın kullanıcı kimliği hesaptan türetilir; aynı hesap yeniden açılınca cihazdaki eski anahtarın yerine yazılır */
async function kullaniciKimligi(role: BiometricRole, identifier: string): Promise<Uint8Array> {
  const ham = new TextEncoder().encode(`biliredu|${role}|${(identifier || '').trim().toLowerCase()}`);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', ham));
}
function saveProfile(p: BiometricProfile) {
  try {
    localStorage.setItem(STORE_KEY(p.role), JSON.stringify(p));
  } catch {
    throw new Error('Tarayıcı depolamasına yazılamadı (gizli sekme olabilir). Parmak izi girişi açılamadı.');
  }
}

// ---------------------------------------------------------------------------- PRF ile gizli değer alma
async function getPrfSecret(credentialId: BufferSource, salt: BufferSource, transports?: string[]): Promise<ArrayBuffer> {
  const assertion: any = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      // Aşama 441: anahtarın kendi taşıma yolları (eskiden 'hybrid' de veriliyordu: Android başka cihaz arayabiliyordu)
      allowCredentials: [{ id: credentialId, type: 'public-key', transports: (transports && transports.length ? transports : ['internal']) as any }],
      userVerification: 'required',
      timeout: 60000,
      extensions: { prf: { eval: { first: salt } } } as any,
    },
  });
  const res = assertion?.getClientExtensionResults?.()?.prf?.results?.first;
  if (!res) throw new Error('Bu cihaz veya tarayıcı güvenli parmak izi girişini (PRF) desteklemiyor. Chrome, Edge veya Safari\'nin güncel sürümünü kullanın.');
  return res as ArrayBuffer;
}

// ---------------------------------------------------------------------------- aç / kullan
/**
 * Parmak izi girişini açar. Mutlaka bir düğme tıklamasının içinden çağrılmalıdır (tarayıcı kuralı).
 * Kullanıcıdan parmak izi 1–2 kez istenebilir (kayıt + doğrulama).
 */
export async function enableBiometricLogin(opts: {
  role: BiometricRole;
  identifier: string;
  name: string;
  password: string;
}): Promise<BiometricProfile> {
  // Aşama 550: tarayıcı isteği düğme dokunuşuna bağlı sayılsın diye create'ten önce yalnız kısa işler yapılır
  // (eskiden önce cihaz denetimi bekleniyordu; iPhone Safari bu yüzden isteği reddedebiliyordu). Destek açılışta denetlendi.
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('Bu cihazda parmak izi / yüz tanıma doğrulayıcısı bulunamadı.');
  }
  const salt = randomBytes(32);
  const userId = await kullaniciKimligi(opts.role, opts.identifier);
  let credential: any;
  try {
    credential = await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { name: RP_NAME },
        user: {
          id: userId as BufferSource,
          name: `${opts.identifier}${opts.role === 'student' ? ' (öğrenci)' : ' (öğretmen)'}`,
          displayName: opts.name || opts.identifier,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        timeout: 60000,
        attestation: 'none',
        extensions: { prf: { eval: { first: salt } } } as any,
      },
    });
  } catch (e) {
    throw friendlyError(e, 'Parmak izi kaydı oluşturulamadı.');
  }
  if (!credential) throw new Error('Parmak izi kaydı oluşturulamadı.');
  const ext = credential.getClientExtensionResults?.() || {};
  if (ext.prf && ext.prf.enabled === false) {
    anahtariCihazdanSil(toB64u(new Uint8Array(credential.rawId))); // Aşama 550: kullanılamayacak anahtar cihazda kalmasın
    throw new Error('Bu cihaz veya tarayıcı güvenli parmak izi girişini desteklemiyor. Chrome, Edge veya Safari\'nin güncel sürümünü kullanın.');
  }
  const credentialId = new Uint8Array(credential.rawId);
  let transports: string[] = ['internal'];
  try {
    const t = credential.response?.getTransports?.();
    if (Array.isArray(t) && t.length) transports = t.filter((x: unknown) => typeof x === 'string');
  } catch {
    /* tarayıcı vermezse 'internal' */
  }

  // Bazı cihazlar gizli değeri kayıtta verir; vermezse ikinci doğrulama AYRI dokunuşla (Aşama 441)
  const secret: ArrayBuffer | undefined = ext.prf?.results?.first;
  if (!secret) throw new BiometricIkinciAdim({ credentialId, salt, transports });
  return kaydiYaz(opts, credentialId, salt, transports, secret);
}

/** Aşama 441: ikinci adım (kullanıcı "Doğrula"ya bastığında). Reddedilirse bir kez 1,5 sn sonra yeniden denenir. */
export async function biometricKaydiTamamla(
  bekleyen: { credentialId: Uint8Array; salt: Uint8Array; transports: string[] },
  opts: { role: BiometricRole; identifier: string; name: string; password: string }
): Promise<BiometricProfile> {
  let secret: ArrayBuffer;
  try {
    secret = await getPrfSecret(bekleyen.credentialId, bekleyen.salt, bekleyen.transports);
  } catch (e: any) {
    if (String(e?.name) !== 'NotAllowedError') throw friendlyError(e, 'Parmak izi doğrulanamadı.');
    await new Promise((r) => setTimeout(r, 1500)); // yeni anahtar cihazda hazır olsun
    try {
      secret = await getPrfSecret(bekleyen.credentialId, bekleyen.salt, bekleyen.transports);
    } catch (e2) {
      throw friendlyError(e2, 'Parmak izi doğrulanamadı.');
    }
  }
  return kaydiYaz(opts, bekleyen.credentialId, bekleyen.salt, bekleyen.transports, secret);
}

/** Aşama 550: ikinci adım tamamlanmadan vazgeçildi ("Şimdi değil"): oluşturulan ama kullanılmayacak anahtar cihazdan silinir */
export function biometricYarimKaydiSil(bekleyen: { credentialId: Uint8Array }): void {
  anahtariCihazdanSil(toB64u(bekleyen.credentialId));
}

async function kaydiYaz(
  opts: { role: BiometricRole; identifier: string; name: string; password: string },
  credentialId: Uint8Array,
  salt: Uint8Array,
  transports: string[],
  secret: ArrayBuffer
): Promise<BiometricProfile> {
  const key = await deriveAesKey(secret, salt);
  const iv = randomBytes(12);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(opts.password));
  const profile: BiometricProfile = {
    v: 1,
    role: opts.role,
    identifier: opts.identifier,
    name: opts.name,
    credentialId: toB64u(credentialId),
    salt: toB64u(salt),
    iv: toB64u(iv),
    cipher: toB64u(cipher),
    createdAt: new Date().toISOString(),
    transports,
  };
  const eski = getBiometricProfile(opts.role);
  saveProfile(profile);
  // Aşama 550: yeniden açılışta eski anahtar (farklıysa) cihazdan da kalkar
  if (eski && eski.credentialId !== profile.credentialId) anahtariCihazdanSil(eski.credentialId);
  return profile;
}

/** Parmak izini doğrular ve kayıtlı giriş bilgisini döndürür. Bir düğme tıklamasının içinden çağrılmalıdır. */
export async function unlockBiometricLogin(role: BiometricRole): Promise<{ identifier: string; password: string; name: string }> {
  const p = getBiometricProfile(role);
  if (!p) throw new Error('Bu cihazda kayıtlı parmak izi girişi yok.');
  let secret: ArrayBuffer;
  try {
    secret = await getPrfSecret(fromB64u(p.credentialId), fromB64u(p.salt), p.transports);
  } catch (e) {
    throw friendlyError(e, 'Parmak izi doğrulanamadı.');
  }
  try {
    const key = await deriveAesKey(secret, fromB64u(p.salt));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64u(p.iv) }, key, fromB64u(p.cipher));
    return { identifier: p.identifier, password: new TextDecoder().decode(plain), name: p.name };
  } catch {
    throw new Error('Kayıtlı parmak izi bilgisi okunamadı. Lütfen şifrenizle girip parmak izi girişini yeniden açın.');
  }
}
