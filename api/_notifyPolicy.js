// ============================================================================
// Aşama 72: BİLDİRİM İZİNLERİ — sunucu tarafı (api/mail.js ve api/push.js kullanır)
// Adı "_" ile başladığı için Vercel bunu ayrı bir adres olarak yayınlamaz; yalnızca içe aktarılır.
// Kategori / alıcı / kanal listesi src/lib/notificationPolicy.ts ile AYNI tutulmalıdır.
// Ayar okunamazsa (tablo yoksa, hata olursa) varsayılan kullanılır: bugüne kadar giden her şey gider,
// veliye hiçbir şey gitmez. Böylece ayar tablosu kurulmadan da sistem eskisi gibi çalışır.
// ============================================================================

const CHANNELS = {
  etut: { ogrenci: ['email', 'push', 'sms', 'whatsapp'], veli: ['email', 'sms', 'whatsapp'], ogretmen: ['email', 'push', 'sms', 'whatsapp'] },
  yoklama: { ogrenci: [], veli: ['email', 'sms'], ogretmen: ['email', 'push', 'sms', 'whatsapp'] }, // Aşama 626: veliye etüt yoklaması SMS'i (gelmedi / geç kaldı) · Aşama 631: e-posta da
  devamsizlik: { ogrenci: [], veli: ['email', 'sms'], ogretmen: ['email', 'push', 'sms'] }, // Aşama 223: gün sonu özeti · Aşama 231: ders sonu bildirimi · Aşama 232: sınır uyarısı · Aşama 391: öğretmen / idare (Ders yoklaması)
  odev: { ogrenci: ['email', 'push', 'sms', 'whatsapp'], veli: ['email', 'sms', 'whatsapp'], ogretmen: [] },
  plan: { ogrenci: ['email', 'push', 'sms', 'whatsapp'], veli: ['sms', 'whatsapp'], ogretmen: ['email', 'sms', 'whatsapp'] }, // Aşama 441: veli e-postası otomatik değil, öğretmen plan gönderirken işaretler
  soru: { ogrenci: ['email', 'push', 'sms', 'whatsapp'], veli: ['email', 'sms', 'whatsapp'], ogretmen: [] },
  deneme: { ogrenci: ['email', 'sms', 'whatsapp'], veli: ['email', 'sms', 'whatsapp'], ogretmen: [] },
  mesaj: { ogrenci: ['push', 'whatsapp'], veli: ['whatsapp'], ogretmen: ['push', 'whatsapp'] },
  tebrik: { ogrenci: ['push', 'whatsapp'], veli: ['whatsapp'], ogretmen: [] },
  takvim: { ogrenci: [], veli: [], ogretmen: ['email', 'sms'] }, // Aşama 328: yaklaşan zümre etkinliği
  oyun: { ogrenci: ['push'], veli: [], ogretmen: [] }, // Aşama 385: yeni oyun
  veli_iletisim: { ogrenci: [], veli: [], ogretmen: ['push', 'email'] }, // Aşama 409: tekrar arama günü ve yönlendirilen veli notu · Aşama 621: e-posta (tekrar günü, ay sonu özeti)
  iletilemedi: { ogrenci: [], veli: [], ogretmen: ['push'] }, // Aşama 511: ulaşmayan (geri dönen) e-posta, gönderene ve kurum yöneticisine
  talep: { ogrenci: [], veli: [], ogretmen: ['email', 'push', 'sms'] }, // Aşama 456: talep (yeni, karar, teslim) · Aşama 486: anlık bildirim + hatırlatma
  kocluk: { ogrenci: [], veli: [], ogretmen: ['push'] },
  yoklama_eksik: { ogrenci: [], veli: [], ogretmen: ['push', 'sms'] }, // Aşama 631: etüt yoklaması alınmadı → etüdün öğretmenine (SMS varsayılan açık) // Aşama 620: koçluk öğrencisi görev yaptı / soru girdi → koçuna anlık
  program: { ogrenci: ['push'], veli: [], ogretmen: [] }, // Aşama 655: ders programı yayımlanınca öğrenciye (varsayılan KAPALI)
};

/** E-posta olayı → kategori. Listede olmayanlar (hesap bilgisi, deneme e-postası) her zaman gönderilir. */
export const MAIL_EVENT_CATEGORY = {
  'homework-created': 'odev',
  'homework-reminder': 'odev',
  'etut-created': 'etut',
  'etut-scheduled': 'etut',
  'etut-changed': 'etut',
  'etut-cancelled': 'etut',
  'etut-attendance': 'yoklama',
  'etut-no-attendance': 'yoklama',
  'etut-yoklama-ozet': 'yoklama', // Aşama 501: günün son etüdünden sonra Müdür Yrd. + Rehberlik'e özet
  'etut-eksik-ogrenci': 'etut', // Aşama 422: rehberliğe etüde yazılmamış öğrenciler
  'etut-konu-onay': 'etut', // Aşama 423: ders öğretmenine etüt konusu sorusu
  'etut-veli-bilgi': 'etut', // Aşama 631: veliye etüt bilgisi e-postası (SMS ile aynı zamanda)
  'etut-veli-yoklama': 'yoklama', // Aşama 631: veliye etüt devamsızlığı e-postası
  'etut-konu-degisti': 'etut', // Aşama 423: değişen konu rehberliğe
  'ders-devamsizlik-ozet': 'devamsizlik', // Aşama 223
  'ders-devamsizlik-ders': 'devamsizlik', // Aşama 231: ders sonu bildirimi
  'ders-devamsizlik-sinir': 'devamsizlik', // Aşama 232: devamsızlık sınırı uyarısı (veli)
  'ders-yoklama-ozet': 'devamsizlik', // Aşama 501: Müdür Yrd.'ya günde iki özet
  'ders-yoklama-gecikme': 'devamsizlik', // Aşama 391: idareye "ders yoklaması alınmadı" (eskiden izinsiz, her zaman giderdi)
  'ders-devamsizlik-sinir-idare': 'devamsizlik', // Aşama 391: idareye devamsızlık sınırı özeti
  'question-target': 'soru',
  'plan-sent': 'plan',
  'plan-report': 'plan',
  'deneme-karne': 'deneme',
  'akademik-takvim': 'takvim', // Aşama 328
  'talep-yeni': 'talep', // Aşama 456: seçilen müdür yardımcısına / müdüre
  'talep-karar': 'talep', // Aşama 456: talep eden öğretmene (onay / red)
  'talep-teslim': 'talep', // Aşama 456: talep eden öğretmene (satın alma tamamlandı / arıza giderildi)
  'talep-not': 'talep', // Aşama 488: bilgi sorusu (yazana) / yanıt (alıcıya)
  'talep-hatirlat': 'talep', // Aşama 486: 3 iş günüdür bekleyen talep, seçilen alıcıya
  'talep-yonetici-ozet': 'talep', // Aşama 486: 5 iş günüdür bekleyen talepler, müdür + kurum yöneticilerine
  'akademik-durum-sor': 'takvim', // Aşama 375: etkinlik yapıldı mı?
  'akademik-durum': 'takvim', // Aşama 375: durum zümre başkanı + idareye
  'veli-tekrar-ara': 'veli_iletisim', // Aşama 621: tekrar arama / takip günü (sınıf öğretmeni)
  'veli-ay-sonu-ozet': 'veli_iletisim', // Aşama 621: ay sonu arama özeti (idare)
  'veli-toplanti-ogretmen': 'veli_iletisim', // Aşama 621b: toplantıdan 2 gün önce sınıf öğretmenine (eskiden hiçbir ayara bağlı değildi)
  'veli-toplanti-bitti': 'veli_iletisim', // Aşama 621b: öğretmen masasını kapatınca idareye
};

function defaultValue(cat, rec, ch) {
  if (cat === 'program') return false; // Aşama 655: idare Bildirim izinleri'nden açar
  if (cat === 'talep' || cat === 'yoklama_eksik') return ch === 'sms' || ch === 'push'; // Aşama 631: yoklama_eksik // Aşama 456: talepte SMS açık, e-posta kapalı başlar · Aşama 486: anlık bildirim de açık (ücretsiz)
  return rec !== 'veli' && (ch === 'email' || ch === 'push');
}

let cache = null; // { at, policy }
const CACHE_MS = 60 * 1000;

/**
 * Ayarı okur (60 sn önbellek). restFn: (path, { token: 'service' }) => satırlar.
 * Hata olursa null döner (varsayılan kullanılır).
 */
export async function loadPolicy(restFn) {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.policy;
  let policy = null;
  try {
    const rows = await restFn('notification_policy?select=policy&id=eq.default', { token: 'service' });
    policy = rows && rows[0] && rows[0].policy && typeof rows[0].policy === 'object' ? rows[0].policy : null;
  } catch {
    policy = null;
  }
  cache = { at: Date.now(), policy };
  return policy;
}

/** Bu kategori bu alıcıya bu kanaldan gidebilir mi */
export function allowed(policy, cat, rec, ch) {
  if (!cat || !CHANNELS[cat]) return true; // kategorisiz bilgi: her zaman
  const list = CHANNELS[cat][rec] || [];
  // sistemde karşılığı yoksa eski davranış (e-posta / bildirim gider); SMS ve WhatsApp yalnızca açıkça izin verilirse
  if (!list.includes(ch)) return rec !== 'veli' && (ch === 'email' || ch === 'push');
  let v = policy && policy[cat] && policy[cat][rec] ? policy[cat][rec][ch] : undefined;
  // Aşama 391: eski kayıtta ders yoklaması hatırlatması "yoklama" izniyle gidiyordu; yeni ayar kaydedilene kadar o seçim geçerli
  if (v === undefined && cat === 'devamsizlik' && rec === 'ogretmen' && ch === 'push' && policy && policy.yoklama && policy.yoklama.ogretmen) v = policy.yoklama.ogretmen.push;
  // Aşama 631: "yoklama alınmadı" bildirimi eskiden "Yoklama hatırlatması" izniyle gidiyordu; yeni satır kaydedilene kadar o seçim geçerli
  if (v === undefined && cat === 'yoklama_eksik' && rec === 'ogretmen' && ch === 'push' && policy && policy.yoklama && policy.yoklama.ogretmen) v = policy.yoklama.ogretmen.push;
  return typeof v === 'boolean' ? v : defaultValue(cat, rec, ch);
}
