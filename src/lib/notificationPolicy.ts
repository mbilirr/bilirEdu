// ============================================================================
// Aşama 72: BİLDİRİM İZİNLERİ (yönetici ayarı)
// Hangi bilgi (etüt, ödev, plan, soru, deneme …) kime (öğrenci, veli, öğretmen) hangi yolla
// (e-posta, telefon bildirimi, SMS, WhatsApp) gider. Ayar Supabase'de "notification_policy" tablosunda
// tek satırda tutulur; e-posta ve telefon bildirimi gönderen sunucu (api/mail.js, api/push.js) aynı ayarı okur.
// Sunucudaki kopya: api/_notifyPolicy.js — kategori / kanal listesi iki dosyada AYNI tutulmalıdır.
// ============================================================================

export type PolicyCategory = 'etut' | 'yoklama' | 'devamsizlik' | 'odev' | 'plan' | 'soru' | 'deneme' | 'mesaj' | 'tebrik' | 'takvim' | 'oyun' | 'veli_iletisim' | 'talep' | 'iletilemedi' | 'kocluk' | 'yoklama_eksik' | 'program'; // Aşama 655: program · Aşama 631: yoklama_eksik // Aşama 620: kocluk // Aşama 511: ulaşmayan e-posta · Aşama 456: talep · Aşama 223: devamsizlik · Aşama 328: takvim · Aşama 385: oyun · Aşama 409: veli iletişimi
export type PolicyRecipient = 'ogrenci' | 'veli' | 'ogretmen';
export type PolicyChannel = 'email' | 'push' | 'sms' | 'whatsapp';

export type NotificationPolicy = Record<PolicyCategory, Record<PolicyRecipient, Partial<Record<PolicyChannel, boolean>>>>;

export const POLICY_RECIPIENTS: { id: PolicyRecipient; label: string }[] = [
  { id: 'ogrenci', label: 'Öğrenci' },
  { id: 'veli', label: 'Veli' },
  { id: 'ogretmen', label: 'Öğretmen / Yönetici' },
];

export const POLICY_CHANNELS: { id: PolicyChannel; label: string; short: string; live: boolean }[] = [
  { id: 'email', label: 'E-posta', short: 'E-posta', live: true },
  { id: 'push', label: 'Telefon bildirimi (uygulama)', short: 'Bildirim', live: true },
  { id: 'sms', label: 'SMS', short: 'SMS', live: true },
  { id: 'whatsapp', label: 'WhatsApp', short: 'WhatsApp', live: false },
];

/**
 * Her kategori için: açıklama ve hangi alıcıya hangi kanalların SİSTEMDE karşılığı olduğu.
 * Aşama 73: SMS, e-postası olan bilgiler için çalışır (mesaj ve tebrik yalnızca uygulama bildirimiyle gider).
 * WhatsApp seçimi saklanır; otomatik gönderim için ayrı hizmet gerekir.
 * Veliye telefon bildirimi yoktur (velinin uygulama hesabı yok).
 */
export const POLICY_CATEGORIES: {
  id: PolicyCategory;
  label: string;
  hint: string;
  hints?: Partial<Record<PolicyRecipient, string>>; // Aşama 391: alıcı sekmesine göre açıklama (yoksa hint)
  channels: Record<PolicyRecipient, PolicyChannel[]>;
}[] = [
  {
    id: 'etut',
    label: 'Etüt',
    hint: 'Yeni etüt, değişiklik, iptal, etüt hatırlatması',
    hints: { veli: 'Veliye etüt bilgisi (e-posta ve SMS aynı anda): etüt tanımlandıktan 15 dk sonra; ileri tarihe kopyalanan / tekrarlanan etütte etüt günü (başlangıçtan 1 saat önce)' }, // Aşama 626 · Aşama 631: e-posta da
    channels: { ogrenci: ['email', 'push', 'sms', 'whatsapp'], veli: ['email', 'sms', 'whatsapp'], ogretmen: ['email', 'push', 'sms', 'whatsapp'] },
  },
  {
    id: 'yoklama',
    label: 'Yoklama hatırlatması', // Aşama 230 · Aşama 391: ders yoklaması hatırlatması "Ders yoklaması" satırına taşındı
    hint: 'Etüt yoklama bağlantısı (öğretmene) ve idareye günlük etüt yoklama özeti', // Aşama 631: "alınmadı" hatırlatması kendi satırında
    hints: { veli: 'Etüt bitince 5 dk sonra "Gelmedi" / "Geç kaldı" olan öğrencinin velisine (e-posta ve SMS aynı anda)' }, // Aşama 626 · Aşama 631: e-posta da
    channels: { ogrenci: [], veli: ['email', 'sms'], ogretmen: ['email', 'push', 'sms', 'whatsapp'] },
  },
  // Aşama 631: öğretmen etüt yoklamasını girmediyse etüdün öğretmenine SMS (e-posta yok), varsayılan açık
  {
    id: 'yoklama_eksik',
    label: 'Etüt yoklaması alınmadı',
    hint: 'Etüt bitişinden 15 dk sonra yoklama girilmemişse etüdün öğretmenine SMS ve telefon bildirimi (e-posta gitmez)',
    channels: { ogrenci: [], veli: [], ogretmen: ['push', 'sms'] },
  },
  // Aşama 223: ders yoklamasından veliye gün sonu tek özet (varsayılan kapalı) · Aşama 231: ders sonu bildirimi · Aşama 232: devamsızlık sınırı uyarısı
  // Aşama 391: ders programı yoklamasının bütün gönderimleri tek satırda (veli + öğretmen / idare)
  {
    id: 'devamsizlik',
    label: 'Ders yoklaması',
    hint: 'Ders programından alınan yoklama',
    hints: {
      veli: 'Derse gelmedi / geç kaldı bildirimi (ders sonu ya da gün sonu özeti) ve devamsızlık sınırı uyarısı; zamanı Yönetim › Program kurulumu › Ders saatleri altında',
      ogretmen: 'Öğretmene ders yoklaması hatırlatması, idareye "ders yoklaması alınmadı" özeti ve devamsızlık sınırı özeti; alıcılar Yönetim › Program kurulumu › Ders saatleri altında',
    },
    channels: { ogrenci: [], veli: ['email', 'sms'], ogretmen: ['email', 'push', 'sms'] },
  },
  {
    id: 'odev',
    label: 'Ödev',
    hint: 'Yeni ödev ve teslim günü hatırlatması',
    channels: { ogrenci: ['email', 'push', 'sms', 'whatsapp'], veli: ['email', 'sms', 'whatsapp'], ogretmen: [] },
  },
  {
    id: 'plan',
    label: 'Haftalık plan',
    hint: 'Gönderilen plan, günlük plan hatırlatması, öğretmene plan raporu',
    // Aşama 441: veliye plan e-postası otomatik değil; öğretmen plan gönderirken "Velilere de e-posta" işaretler
    channels: { ogrenci: ['email', 'push', 'sms', 'whatsapp'], veli: ['sms', 'whatsapp'], ogretmen: ['email', 'sms', 'whatsapp'] },
  },
  {
    id: 'soru',
    label: 'Soru takibi',
    hint: 'Soru hedefi ve akşam "soru sayını gir" hatırlatması',
    channels: { ogrenci: ['email', 'push', 'sms', 'whatsapp'], veli: ['email', 'sms', 'whatsapp'], ogretmen: [] },
  },
  {
    id: 'deneme',
    label: 'Deneme sonucu',
    hint: 'Deneme karnesi',
    channels: { ogrenci: ['email', 'sms', 'whatsapp'], veli: ['email', 'sms', 'whatsapp'], ogretmen: [] },
  },
  {
    id: 'mesaj',
    label: 'Mesaj ve duyuru',
    hint: 'Duyuru, öğretmen notu, soru cevabı, öğrenciden gelen mesaj',
    channels: { ogrenci: ['push', 'whatsapp'], veli: ['whatsapp'], ogretmen: ['push', 'whatsapp'] },
  },
  {
    id: 'tebrik',
    label: 'Tebrik',
    hint: 'Öğretmenin tebrik mesajı',
    channels: { ogrenci: ['push', 'whatsapp'], veli: ['whatsapp'], ogretmen: [] },
  },
  // Aşama 328: zümre etkinliği yaklaşınca zümre öğretmenlerine (okul dışı 12, okul içi 6 gün önce)
  {
    id: 'takvim',
    label: 'Akademik takvim',
    hint: 'Yaklaşan zümre etkinliği hatırlatması (okul dışı 12 gün, okul içi 6 gün önce), bitince "yapıldı mı?" sorusu ve işaretlenen durumun zümre başkanı + idareye bildirimi (SMS yalnız Ertelendi / İptal); üyeler Akademik takvim › Zümreler',
    channels: { ogrenci: [], veli: [], ogretmen: ['email', 'sms'] },
  },
  // Aşama 385: öğretmen yeni oyun hazırlayınca sınıfın öğrencilerine (uygulama içi bildirim her zaman yazılır)
  {
    id: 'oyun',
    label: 'Oyunlar',
    hint: 'Öğretmen sınıfa yeni oyun hazırlayınca öğrencinin telefonuna bildirim',
    channels: { ogrenci: ['push'], veli: [], ogretmen: [] },
  },
  // Aşama 409: sınıf öğretmenine tekrar arama günü (08:30) ve idare / rehberliğe yönlendirilen veli notu
  // Aşama 621: e-posta — tekrar arama günü (öğretmene) ve ay sonu arama özeti (idareye); kapatılınca ikisi de gitmez
  {
    id: 'veli_iletisim',
    label: 'Veli iletişimi',
    hint: 'Sınıf öğretmenine tekrar arama günü sabah hatırlatması (08:30; bildirim + e-posta), idare / rehberliğe yönlendirilen veli notu bildirimi ve ayın son günü 18:00\'de idareye sınıf sınıf arama özeti, toplantıdan 2 gün önce öğretmene hatırlatma ve masa kapandı e-postası (e-posta; Aşama 621b). Her okulun idaresi ayrıca Veli › Okul geneli › E-postalar\'dan kendi okulu için kapatabilir. Öğrenci adı ve not yazmaz',
    channels: { ogrenci: [], veli: [], ogretmen: ['push', 'email'] },
  },
  // Aşama 456: öğretmenin talebi seçtiği müdür yardımcısına / müdüre gider; onay, red ve teslim talep eden öğretmene
  {
    id: 'talep',
    label: 'Talepler',
    hint: 'Yeni talep seçilen müdür yardımcısına, onay / red / "teslim alabilirsiniz" bildirimi talep eden öğretmene (SMS ve anlık bildirim varsayılan açık, e-posta isteğe bağlı); karar vermeyen alıcıya 3 iş gününde, müdür ve yöneticilere 5 iş gününde hatırlatma gider. Satın alma birimine giden e-posta bu ayardan bağımsızdır; idare onayında kendiliğinden gider.',
    channels: { ogrenci: [], veli: [], ogretmen: ['email', 'push', 'sms'] }, // Aşama 486: anlık bildirim eklendi
  },
  // Aşama 511: gönderilen e-posta alıcının sunucusundan geri dönerse (posta kutusu dolu, adres yok…)
  {
    id: 'iletilemedi',
    label: 'Ulaşmayan e-posta',
    hint: 'Giden e-posta alıcıya ulaşmazsa (posta kutusu dolu, adres yok) e-postayı gönderene ve kurum yöneticisine telefon bildirimi; e-posta Giden e-postalar › Ulaşmayan listesinde nedeniyle görünür',
    channels: { ogrenci: [], veli: [], ogretmen: ['push'] },
  },
  // Aşama 620: koçluk öğrencisinin ilerlemesi koçuna anlık
  {
    id: 'kocluk',
    label: 'Koçluk öğrencisi',
    hint: 'Koçluk grubundaki öğrenci planda bir görevi "yaptım" işaretleyince ya da soru sayısı girince koçuna anlık telefon bildirimi (bugünkü görev durumu / bugünkü soru sayısı, ders ders)',
    channels: { ogrenci: [], veli: [], ogretmen: ['push'] },
  },
  // Aşama 655: idare ders programını yayımlayınca programı değişen sınıfların öğrencilerine (vekil ve iptalde gitmez)
  {
    id: 'program',
    label: 'Ders programı',
    hint: 'İdare ders programını yayımlayınca programı değişen sınıfın öğrencilerine telefon bildirimi (hangi tarihten itibaren geçerli olduğu yazar). Vekil öğretmen ve ders iptalinde gitmez. Varsayılan kapalı.',
    channels: { ogrenci: ['push'], veli: [], ogretmen: [] },
  },
];

/** Varsayılan: bugüne kadar gönderilen her şey açık, veliye ve SMS / WhatsApp kapalı (davranış değişmez) */
export function defaultPolicy(): NotificationPolicy {
  const out = {} as NotificationPolicy;
  for (const c of POLICY_CATEGORIES) {
    out[c.id] = { ogrenci: {}, veli: {}, ogretmen: {} };
    for (const r of POLICY_RECIPIENTS) {
      for (const ch of c.channels[r.id]) {
        // Aşama 456: talepte SMS açık, e-posta kapalı başlar · Aşama 631: "Etüt yoklaması alınmadı" da SMS + bildirim açık
        out[c.id][r.id][ch] = c.id === 'program' ? false /* Aşama 655: varsayılan kapalı */ : c.id === 'talep' || c.id === 'yoklama_eksik' ? ch === 'sms' || ch === 'push' : r.id !== 'veli' && (ch === 'email' || ch === 'push');
      }
    }
  }
  return out;
}

/** Kayıttan gelen (eksik / eski) ayarı tam ve geçerli hâle getirir */
export function normalizePolicy(raw: unknown): NotificationPolicy {
  const base = defaultPolicy();
  const src = raw && typeof raw === 'object' ? (raw as any) : {};
  for (const c of POLICY_CATEGORIES) {
    for (const r of POLICY_RECIPIENTS) {
      for (const ch of c.channels[r.id]) {
        let v = src?.[c.id]?.[r.id]?.[ch];
        // Aşama 391: eski kayıtta ders yoklaması hatırlatması "Yoklama hatırlatması" izniyle gidiyordu; seçim korunur
        if (v === undefined && c.id === 'devamsizlik' && r.id === 'ogretmen' && ch === 'push') v = src?.yoklama?.ogretmen?.push;
        if (v === undefined && c.id === 'yoklama_eksik' && r.id === 'ogretmen' && ch === 'push') v = src?.yoklama?.ogretmen?.push; // Aşama 631
        if (typeof v === 'boolean') base[c.id][r.id][ch] = v;
      }
    }
  }
  return base;
}
