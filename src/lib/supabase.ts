import { createClient } from '@supabase/supabase-js';
import { oturumDeposu, acikKalGeciciSekme } from './acikKal';
import { portalFetchYap } from './portalBasligi'; // Aşama 473

// Safe placeholder key for initialisation when VITE_SUPABASE_ANON_KEY is not yet set in environment.
// This prevents @supabase/supabase-js from throwing fatal synchronous "Error: supabaseKey is required." during module startup.
const DEFAULT_FALLBACK_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.placeholder-anon-key';

// Aşama 671: canlı adres varsayılanı YALNIZ yayın derlemesinde (vite build). Yerel deneme (npm run dev) ortam
// değişkeni olmadan açılırsa canlı veritabanına değil, var olmayan yerel adrese gider; hiçbir istek canlıya ulaşmaz.
const CANLI_SUPABASE_URL = 'https://ikkmlahnsnzzuagmaxqg.supabase.co';
const YEREL_BOS_URL = 'http://127.0.0.1:54321';
const ortamUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();

export const SUPABASE_URL = ortamUrl || (import.meta.env.PROD ? CANLI_SUPABASE_URL : YEREL_BOS_URL);

if (!ortamUrl && !import.meta.env.PROD && typeof console !== 'undefined') {
  console.warn('[biliredu] Yerel ayar yok (.env.local): canlı veritabanına bağlanılmadı. Aşama 671.');
}

const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const isSupabaseConfigured = Boolean(
  rawAnonKey &&
  rawAnonKey !== 'your_legacy_anon_jwt_key_here' &&
  rawAnonKey !== DEFAULT_FALLBACK_ANON_KEY
);

export const SUPABASE_ANON_KEY = isSupabaseConfigured
  ? (rawAnonKey as string)
  : DEFAULT_FALLBACK_ANON_KEY;

export const SUPABASE_CONFIG = {
  projectId: 'ikkmlahnsnzzuagmaxqg',
  url: SUPABASE_URL,
  anonKey: isSupabaseConfigured ? SUPABASE_ANON_KEY : '',
  restApi: `${SUPABASE_URL}/rest/v1/`,
};

// Şifre sıfırlama e-postasındaki bağlantıyla mı gelindi? Supabase adresi işleyip temizlemeden ÖNCE okunur.
const initialUrlIsRecovery =
  typeof window !== 'undefined' &&
  /type=recovery/.test(`${window.location.hash}${window.location.search}`);

// Aşama 550: şifre yenileme bağlantısıyla (kendi e-postamız ?sifre= ya da eski type=recovery) açılan sekmede geçici oturum
// yalnız bu sekmeye yazılır; cihazdaki "Bu cihazda açık kal" oturumu (başka bir hesap da olabilir) bozulmaz.
// Aşama 765: yetkilinin QR bağlantısı (?yenile=) da aynı geçici oturumla açılır
if (typeof window !== 'undefined' && (initialUrlIsRecovery || /[?&](sifre|yenile)=/.test(window.location.search))) acikKalGeciciSekme();

// GÜVENLİK: Giriş oturumu (JWT) varsayılan olarak yalnızca bu sekme açıkken saklanır (sessionStorage).
// Sekme/tarayıcı kapanınca oturum da biter; "uygulamadan çıkılmış ama arka planda geçerli oturum kalmış" durumu oluşmaz.
// Aşama 295: kişi girişte "Bu cihazda açık kal"ı işaretlediyse oturum 30 gün cihazda durur (lib/acikKal.ts).
// Eski sürümlerden kalan kalıcı oturum anahtarlarını da o dosya açılışta temizler.

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storage: oturumDeposu,
  },
  // Aşama 473: seçili portal her veri isteğine başlıkla eklenir; veritabanı rolleri o portala göre keser (sql/473)
  global: { fetch: portalFetchYap((...a) => fetch(...a)) },
});

// --- ŞİFRE SIFIRLAMA (PASSWORD RECOVERY) DURUMU ---
// Dinleyici istemci oluşturulur oluşturulmaz bağlanır; böylece Supabase'in açılışta yaydığı
// PASSWORD_RECOVERY olayı hiçbir zaman kaçırılmaz.
let passwordRecoveryActive = initialUrlIsRecovery;
const passwordRecoveryListeners = new Set<() => void>();

supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    passwordRecoveryActive = true;
    passwordRecoveryListeners.forEach((listener) => listener());
  }
});

// Aşama 262: kendi e-postamızdaki şifre yenileme bağlantısı (/?sifre=<tek kullanımlık özet>).
// Özet hemen adresten silinir (yenilemede tekrar denenmez), Supabase'de doğrulanır; doğrulanınca geçici oturum açılır
// ve yeni şifre penceresi açılır. Supabase'in kendi sıfırlama e-postası kullanılmaz.
let sifreBaglantisi: Promise<string | null> = Promise.resolve(null);
try {
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    const token = url.searchParams.get('sifre') || '';
    // Aşama 765: QR bağlantısı (/?yenile=<jeton>, 15 dk, bir kez) — jeton sunucuda yenileme özetine çevrilir,
    // sonra aşağıdaki /?sifre= yoluyla aynı şekilde doğrulanır. Jeton adresten hemen silinir.
    const jeton = token ? '' : url.searchParams.get('yenile') || '';
    if (jeton) {
      url.searchParams.delete('yenile');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      passwordRecoveryActive = true;
      const gecersiz = 'Bu QR kodunun süresi dolmuş ya da daha önce kullanılmış. Öğretmeninden yeni QR iste.';
      sifreBaglantisi = /^[A-Za-z0-9_-]{32}$/.test(jeton)
        ? fetch('/api/giris', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'jeton', jeton }) })
            .then((r) => r.json().catch(() => null))
            .then((d: any) =>
              d && d.ok && typeof d.sifre === 'string' && /^[A-Za-z0-9_-]{10,200}$/.test(d.sifre)
                ? supabase.auth
                    .verifyOtp({ type: 'recovery', token_hash: d.sifre })
                    .then(({ error }) => (!error ? null : /biliredu_donduruldu/i.test(error.message || '') ? 'Kurumunuzun hesabı geçici olarak durduruldu; şu an şifre yenilenemez. Bilgi için okulunuzla görüşün.' : gecersiz))
                : d && d.donduruldu
                  ? 'Kurumunuzun hesabı geçici olarak durduruldu; şu an şifre yenilenemez. Bilgi için okulunuzla görüşün.'
                  : gecersiz
            )
            .catch(() => 'Bağlantı doğrulanamadı. İnternet bağlantınızı kontrol edip sayfayı yenileyin.')
        : Promise.resolve(gecersiz);
    }
    if (token) {
      url.searchParams.delete('sifre');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      if (/^[A-Za-z0-9_-]{10,200}$/.test(token)) {
        passwordRecoveryActive = true;
        sifreBaglantisi = supabase.auth
          .verifyOtp({ type: 'recovery', token_hash: token })
          .then(({ error }) =>
            !error
              ? null
              : /biliredu_donduruldu/i.test(error.message || '') // Aşama 368: kurum dondurulmuş
                ? 'Kurumunuzun hesabı geçici olarak durduruldu; şu an şifre yenilenemez. Bilgi için okulunuzla görüşün.'
                : 'Bağlantının süresi dolmuş ya da daha önce kullanılmış. Giriş ekranından yeniden "Şifremi unuttum" isteyin.'
          )
          .catch(() => 'Bağlantı doğrulanamadı. İnternet bağlantınızı kontrol edip sayfayı yenileyin.');
      }
    }
  }
} catch {
  // adres okunamadı: yok say
}

/** Şifre bağlantısı doğrulandı mı? Hata varsa açıklaması, yoksa null (bağlantı yoksa hemen null) */
export function passwordRecoveryLinkReady(): Promise<string | null> {
  return sifreBaglantisi;
}

export function isPasswordRecoveryActive(): boolean {
  return passwordRecoveryActive;
}

export function clearPasswordRecovery(): void {
  passwordRecoveryActive = false;
}

export function onPasswordRecovery(listener: () => void): () => void {
  passwordRecoveryListeners.add(listener);
  return () => {
    passwordRecoveryListeners.delete(listener);
  };
}

// Helper to check connection health or Supabase readiness
export async function testSupabaseConnection(): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }
  try {
    const { error } = await supabase.from('students').select('id').limit(1);
    // If the table exists or returns empty data without network crash, we're connected
    if (error && error.code !== 'PGRST116') {
      console.warn('Supabase ping notice:', error.message);
    }
    return true;
  } catch (err) {
    console.warn('Supabase offline or fallback active:', err);
    return false;
  }
}

export interface EdgeCreateUserPayload {
  action?: string;
  type?: 'student' | 'teacher';
  id?: string;
  identifier?: string;
  name?: string;
  password?: string;
  [key: string]: unknown;
}

export interface EdgeCreateUserResponse {
  success: boolean;
  type?: string;
  id?: string;
  auth_user_id?: string | null;
  email?: string;
  account?: boolean;
  created?: boolean;
  password_set?: boolean;
  results?: Array<{ ok: boolean; id: string; error?: string; auth_user_id?: string | null; deleted?: boolean }>;
  student?: Record<string, any>;
  status?: string;
  role?: string;
  [key: string]: unknown;
}

/**
 * Bir Supabase sunucu fonksiyonunu (Edge Function) çağırır ve sunucunun döndürdüğü
 * Türkçe hata mesajını olduğu gibi fırlatır.
 * requireSession: true ise giriş yapmış kullanıcının oturum anahtarı zorunludur.
 */
export async function invokeEdgeFunction<T = any>(
  name: string,
  body: Record<string, unknown>,
  options: { requireSession?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.requireSession) {
    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr || !sessionData?.session?.access_token) {
      throw new Error('Oturumunuzun süresi dolmuş. Lütfen çıkış yapıp tekrar giriş yapınız.');
    }
    headers.Authorization = `Bearer ${sessionData.session.access_token}`;
  }

  let result: { data: any; error: any };
  try {
    result = await supabase.functions.invoke(name, { body, headers });
  } catch (err: any) {
    throw new Error(`Sunucuya ulaşılamadı: ${err?.message || 'bağlantı hatası'}`);
  }

  const { data, error } = result;
  if (error) {
    let detail = '';
    const ctx = (error as any).context;
    try {
      if (ctx && typeof ctx.json === 'function') {
        const errBody = await ctx.json();
        detail = errBody?.error || errBody?.message || '';
      }
    } catch {
      // gövde okunamadı
    }
    if (ctx?.status === 404 && !detail) {
      detail = `Sunucu fonksiyonu (${name}) bulunamadı. Supabase panelinde Edge Functions bölümünde "${name}" adıyla kurulu olduğundan emin olunuz.`;
    }
    if (!detail && (error as any).name === 'FunctionsFetchError') {
      detail = `Sunucu fonksiyonuna (${name}) ulaşılamadı. İnternet bağlantınızı kontrol ediniz.`;
    }
    throw new Error(detail || error.message || 'Sunucu işlemi başarısız oldu.');
  }
  return data as T;
}

/**
 * 'create-user' sunucu fonksiyonu: giriş hesabı işlemleri (yönetici / öğretmen oturumu gerekir).
 */
export async function invokeCreateUserEdgeFunction(
  payload: EdgeCreateUserPayload
): Promise<EdgeCreateUserResponse> {
  return invokeEdgeFunction<EdgeCreateUserResponse>('create-user', payload, { requireSession: true });
}
