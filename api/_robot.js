// ============================================================================
// Aşama 550: ROBOT DOĞRULAMASI (Cloudflare Turnstile) — sunucu tarafı tek kaynak
// Giriş dışındaki oturumsuz istekler (hatalı giriş kaydı [339], şifremi unuttum [550]) robot jetonunu burada denetler.
// Vercel'de TURNSTILE_SECRET_KEY yoksa denetim yapılmaz (eskisi gibi yalnız sunucudaki sınırlar geçerlidir).
// Bu dosya Vercel'de ayrı işlev sayılmaz (adı _ ile başlar).
// ============================================================================

export function istemciIp(req) {
  const real = String((req && req.headers && req.headers['x-real-ip']) || '').trim();
  if (real) return real.slice(0, 64);
  return String((req && req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim().slice(0, 64);
}

export const robotAnahtariVar = () => !!String(process.env.TURNSTILE_SECRET_KEY || '').trim();

/** Jeton geçerli mi? Anahtar girilmemişse true (denetim kapalı). Cloudflare'e ulaşılamazsa false. */
export async function robotGecerli(token, ip) {
  const secret = String(process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) return true;
  if (typeof token !== 'string' || !token || token.length > 4096) return false;
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const d = await r.json().catch(() => null);
    return !!(d && d.success);
  } catch {
    return false;
  }
}
