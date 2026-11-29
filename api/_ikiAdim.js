// ============================================================================
// Aşama 294: iki adımlı giriş — sunucu denetimi (kurum.js, mail.js, push.js ortak)
// Hesapta doğrulanmış kod uygulaması varsa, sunucu işlevleri yalnız kodu girilmiş oturumu (aal2) kabul eder.
// Şifreyi bilen ama kodu giremeyen biri ekranı atlayıp bu adreslere doğrudan istek atamaz.
// Aşama 440: öğretmenler de açabilir. Sistem sahibinin kuruma geçiş / kullanıcı gözüyle bak oturumları sunucunun
// ürettiği kodsuz oturumlardır; bunlar veritabanındaki AYNI kuralla (iki_adim_gecerli, sql/440) tanınır ve geçer.
// Yalnız kodsuz oturumda veritabanına sorulur; iki adımı açık olmayan hesapta ek istek yoktur.
// ============================================================================

const DEFAULT_SUPABASE_URL = 'https://ikkmlahnsnzzuagmaxqg.supabase.co';

// Oturum anahtarının güven düzeyi. İmza denetimi gerekmez: anahtar az önce Supabase'e doğrulatıldı (/auth/v1/user).
function aalOf(accessToken) {
  try {
    const part = String(accessToken).split('.')[1] || '';
    const json = JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return typeof json.aal === 'string' ? json.aal : '';
  } catch {
    return '';
  }
}

// Aşama 440: kodsuz oturum sunucunun ürettiği geçiş / gözü oturumu mu (veritabanı karar verir; işlev yoksa hayır)
async function sunucuOturumu(accessToken) {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  try {
    const r = await fetch(`${url}/rest/v1/rpc/iki_adim_gecerli`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!r.ok) return false;
    return (await r.json()) === true;
  } catch {
    return false;
  }
}

/** user: /auth/v1/user yanıtı. true = kod uygulaması tanımlı ama bu oturumda kod girilmemiş (geçiş / gözü oturumu hariç) */
export async function ikiAdimEksik(user, accessToken) {
  const factors = (user && Array.isArray(user.factors) ? user.factors : []).filter((f) => f && f.status === 'verified');
  if (!factors.length || aalOf(accessToken) === 'aal2') return false;
  return !(await sunucuOturumu(accessToken));
}

export const IKI_ADIM_MESAJ = 'İki adımlı doğrulama gerekli. Kodu girip yeniden deneyin.';
