// ============================================================================
// Aşama 377: gönderim kayıtlarındaki (mail_log, sms_log) olay adlarının Türkçesi ve süzgeç grubu.
// Yeni bir e-posta / SMS olayı eklenince buraya da yazılır; yazılmazsa kayıtta adı olduğu gibi görünür.
// ============================================================================
export type OlayGrubu = 'odev' | 'etut' | 'takvim' | 'ders' | 'deneme' | 'hesap' | 'diger';

const OLAY: Record<string, [string, OlayGrubu]> = {
  'homework-created': ['Yeni ödev', 'odev'],
  'homework-reminder': ['Ödev hatırlatma', 'odev'],
  'question-target': ['Soru hedefi', 'odev'],
  'plan-sent': ['Haftalık plan', 'odev'],
  'plan-report': ['Plan raporu', 'odev'],
  'plan-veli': ['Haftalık plan (veli)', 'odev'], // Aşama 441
  'plan-report-veli': ['Plan sonucu (veli)', 'odev'], // Aşama 441
  'odev-sonuc-veli': ['Ödev sonucu (veli)', 'odev'], // Aşama 624
  'etut-created': ['Yeni etüt', 'etut'],
  'etut-assigned': ['Etüt atandı', 'etut'],
  'etut-changed': ['Etüt değişti', 'etut'],
  'etut-cancelled': ['Etüt iptal', 'etut'],
  'etut-unassigned': ['Etüt başkasına verildi', 'etut'],
  'etut-attendance': ['Etüt yoklama bağlantısı', 'etut'],
  'etut-scheduled': ['Etüt hatırlatması', 'etut'],
  'etut-no-attendance': ['Yoklama alınmadı uyarısı', 'etut'],
  'etut-yoklama-ozet': ['Etüt yoklaması özeti (günlük)', 'etut'], // Aşama 501
  'etut-eksik-ogrenci': ['Etüde yazılmamış öğrenciler', 'etut'], // Aşama 422
  'etut-konu-onay': ['Etüt konusu sorusu', 'etut'], // Aşama 423
  'etut-konu-degisti': ['Etüt konusu değişti', 'etut'], // Aşama 423
  'akademik-takvim': ['Zümre etkinliği yaklaşıyor', 'takvim'],
  'akademik-durum-sor': ['Etkinlik yapıldı mı?', 'takvim'],
  'akademik-durum': ['Etkinlik durumu', 'takvim'],
  'talep-yeni': ['Yeni talep', 'diger'], // Aşama 456
  'talep-karar': ['Talep kararı', 'diger'], // Aşama 456
  'talep-teslim': ['Talep teslimi', 'diger'], // Aşama 456
  'talep-birim': ['Satın alma birimine talep', 'diger'], // Aşama 456
  'talep-not': ['Talepte bilgi sorusu / yanıt', 'diger'], // Aşama 488
  'talep-hatirlat': ['Bekleyen talep hatırlatması', 'diger'], // Aşama 486
  'talep-yonetici-ozet': ['Bekleyen talepler özeti', 'diger'], // Aşama 486
  'ders-devamsizlik-ders': ['Derse gelmedi', 'ders'],
  'ders-devamsizlik-ozet': ['Günlük devamsızlık özeti', 'ders'],
  'ders-devamsizlik-sinir': ['Devamsızlık sınırı', 'ders'],
  'ders-devamsizlik-sinir-idare': ['Devamsızlık sınırı (idare)', 'ders'],
  'ders-yoklama-gecikme': ['Ders yoklaması alınmadı', 'ders'],
  'ders-yoklama-ozet': ['Ders yoklaması özeti (günde iki)', 'ders'], // Aşama 501
  'deneme-karne': ['Deneme karnesi', 'deneme'],
  'deneme-karne-link': ['Deneme karnesi bağlantısı', 'deneme'],
  'burs-sonuc': ['Bursluluk sonucu (veli)', 'deneme'], // Aşama 758
  'deneme-karne-veli': ['Deneme karnesi (veli)', 'deneme'],
  'parent-announce': ['Veli duyurusu', 'diger'],
  'veli-gorunum': ['Veli görünümü bağlantısı', 'diger'],
  'teacher-created': ['Öğretmen hesabı açıldı', 'hesap'],
  'teacher-account': ['Öğretmen giriş bilgisi', 'hesap'],
  'teacher-updated': ['Öğretmen bilgileri', 'hesap'],
  'teacher-access': ['Öğretmen yetkileri', 'hesap'],
  'teacher-role': ['Öğretmen rolü', 'hesap'],
  'teacher-status': ['Öğretmen hesap durumu', 'hesap'],
  'teacher-email-changed': ['E-posta değişikliği', 'hesap'],
  'sifre-sifirla': ['Şifre sıfırlama', 'hesap'],
  'giris-kilit': ['Giriş kilidi uyarısı', 'hesap'],
  'kurtarma-kilit': ['Şifre kurtarma kilidi', 'hesap'], // Aşama 765
  'kurtarma-veli': ['Şifre yenileme veli bilgisi', 'hesap'], // Aşama 765
  'kurum-durum': ['Kurum durumu', 'hesap'],
  'sms-test': ['Sınama', 'diger'],
  test: ['Sınama', 'diger'],
};

export const olayAdi = (e: string): string => OLAY[e]?.[0] || e;
export const olayGrubu = (e: string): OlayGrubu => OLAY[e]?.[1] || 'diger';

// Aşama 511: geri dönen (alıcıya ulaşmayan) e-postanın nedeni. Sunucudaki kopya: api/mail.js GERI_DONUS_ADI
export type GeriDonusTuru = 'kutu_dolu' | 'adres_yok' | 'alan_yok' | 'hesap_kapali' | 'reddedildi' | 'diger';
const GERI_DONUS: Record<GeriDonusTuru, string> = {
  kutu_dolu: 'Posta kutusu dolu',
  adres_yok: 'Adres bulunamadı',
  alan_yok: 'Alan adı bulunamadı',
  hesap_kapali: 'Alıcının hesabı kapalı',
  reddedildi: 'Alıcının sunucusu reddetti',
  diger: 'Alıcıya ulaşmadı',
};
export const geriDonusAdi = (t: string | null | undefined): string => GERI_DONUS[(t || 'diger') as GeriDonusTuru] || GERI_DONUS.diger;
/** Aşama 511: "ulaşmadı" = hiç gönderilemedi (failed) ya da gönderildi ama geri döndü. Bütün sayılar bu kuralla sayılır. */
export const ulasmadi = (r: { status: string; geri_donus_at?: string | null }): boolean => r.status === 'failed' || !!r.geri_donus_at;
