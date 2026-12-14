// Aşama 694: "Yoklama alınmadı" SMS'indeki KISA, imzalı ve girişsiz yoklama bağlantısı.
// E-postadaki uzun bağlantı (…/?yoklama=<json>.<imza>) SMS'i 3-4 parçaya böler; bu kod aynı etüt + öğretmen
// için ~60 karakterlik bir kod üretir: <etüt>.<öğretmen>.<imza14>. Aynı girişsiz yoklama sayfasını açar,
// aynı kayıtlara yazar. İmza sunucunun gizli anahtarıyla (MAIL_SECRET_KEY, yoksa servis anahtarı) atılır;
// kod değiştirilirse açılmaz. Süre: etüt tarihinden itibaren 60 gün (api/mail.js loadAttendanceContext).
// Adı "_" ile başladığı için Vercel bunu ayrı bir adres olarak yayınlamaz; api/push.js üretir, api/mail.js doğrular.
import crypto from 'node:crypto';

const HAM_ID = /^[A-Za-z0-9-]{1,80}$/;
// İmza: HMAC'ın ilk 72 biti, 36'lık tabanda 14 harf/rakam (bağlantı SMS'te "-" ya da "_" ile bitip kopmasın diye).
const KOD = /^([A-Za-z0-9_-]{1,90})\.([A-Za-z0-9_-]{1,90})\.([0-9a-z]{14})$/;
const SITE = 'https://www.biliredu.com';

function gizliTaban(taban) {
  return taban || process.env.MAIL_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}
function anahtar(taban) {
  return crypto.createHash('sha256').update(`etut-attendance-kisa:${taban}`).digest();
}
function imza(taban, etutId, teacherId) {
  const h = crypto.createHmac('sha256', anahtar(taban)).update(`kisa:${etutId}|${teacherId}`).digest();
  return BigInt(`0x${h.subarray(0, 9).toString('hex')}`).toString(36).padStart(14, '0');
}
// Kimlik → kısa parça (geri dönüşü tek anlamlı):
//   "etut-1765700000000-ab12c" → "-mj6…-ab12c"  (önek atılır, zaman damgası 36'lık tabana çevrilir; "-" ile başlar)
//   "etut-abc"                 → "abc"          (önek atılır)
//   başka biçim                → "_" + kimlik   (olduğu gibi)
function sikistir(id, onek) {
  if (!id.startsWith(onek) || id.length <= onek.length) return `_${id}`;
  const govde = id.slice(onek.length);
  if (govde.startsWith('-')) return `_${id}`;
  const m = /^([1-9]\d{9,14})(-[A-Za-z0-9-]*)?$/.exec(govde);
  if (m && Number.isSafeInteger(Number(m[1]))) return `-${Number(m[1]).toString(36)}${m[2] || ''}`;
  return govde;
}
function ac(parca, onek) {
  if (parca.startsWith('_')) return parca.slice(1);
  if (parca.startsWith('-')) {
    const m = /^-([0-9a-z]{1,11})(-[A-Za-z0-9-]*)?$/.exec(parca);
    if (!m) return '';
    const n = parseInt(m[1], 36);
    if (!Number.isSafeInteger(n) || n.toString(36) !== m[1]) return '';
    return `${onek}${n}${m[2] || ''}`;
  }
  return onek + parca;
}

/** Etüt + öğretmen için kısa kod; kimlik beklenmedik karakter içerir ya da anahtar yoksa null. */
export function kisaYoklamaKodu(etutId, teacherId, taban) {
  const e = String(etutId || '');
  const t = String(teacherId || '');
  const g = gizliTaban(taban);
  if (!g || !HAM_ID.test(e) || !HAM_ID.test(t)) return null;
  return `${sikistir(e, 'etut-')}.${sikistir(t, 'teacher-')}.${imza(g, e, t)}`;
}

/** Kısa yoklama bağlantısı (https://www.biliredu.com/?y=…); üretilemezse null. */
export function kisaYoklamaUrl(etutId, teacherId, taban) {
  const kod = kisaYoklamaKodu(etutId, teacherId, taban);
  return kod ? `${SITE}/?y=${kod}` : null;
}

/** Kod kısa biçimde mi (3 parça) — uzun e-posta kodu (2 parça) ayrı doğrulanır. */
export function kisaKodMu(kod) {
  return typeof kod === 'string' && KOD.test(kod);
}

/** Kısa kodu doğrular: { etutId, teacherId } ya da null (biçim/imza hatalı). */
export function kisaYoklamaCoz(kod, taban) {
  if (typeof kod !== 'string') return null;
  const m = KOD.exec(kod);
  if (!m) return null;
  const g = gizliTaban(taban);
  if (!g) return null;
  const etutId = ac(m[1], 'etut-');
  const teacherId = ac(m[2], 'teacher-');
  if (!HAM_ID.test(etutId) || !HAM_ID.test(teacherId)) return null;
  const a = Buffer.from(m[3]);
  const b = Buffer.from(imza(g, etutId, teacherId));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { etutId, teacherId };
}
