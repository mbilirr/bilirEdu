import type { KurumModule, TeacherTabType } from '../types';

// ============================================================================
// Aşama 302: KURUM BÖLÜMLERİ VE PORTAL TANIMLARI (veri servisinden ayrıldı, ayırmanın 4. parçası)
// Kurum bölümlerinin listesi (Ödevler, Etütler…), hangi sekmenin hangi bölüme bağlı olduğu, kurum bilgisinin biçimi
// (MyKurumState), portal adları ve her portalda geçerli roller. Yalnız sabit tanımlar ve iki küçük okuma işlevi;
// kod dataService.ts'ten kelimesi kelimesine taşındı, davranış aynıdır. Ekranlar bunları eskisi gibi
// dataService'ten de alabilir (oradan yeniden dışa verilir).
// ============================================================================
// Aşama 18: kurum bölümleri (genel yöneticinin kurumlara açıp kapattığı bölümler)
export const KURUM_MODULES: Array<{ key: KurumModule; title: string; description: string }> = [
  { key: 'homework', title: 'Ödevler', description: 'Ödev verme ve ödev kontrolü' },
  { key: 'etut', title: 'Etütler', description: 'Etüt planlama ve etüt yoklaması' },
  { key: 'questions', title: 'Soru Takibi', description: 'Soru sayıları ve öğrenciye soru hedefi verme' },
  { key: 'grades', title: 'Dersler', description: 'Ders programı, ders yoklaması ve sınav notu' } /* Aşama 220 */,
  { key: 'messages', title: 'Mesajlar', description: 'Öğrenci mesajlarını cevaplama' },
  { key: 'archive', title: 'Arşiv', description: 'Plan ve zümre evrakı yükleme' },
  { key: 'manage_students', title: 'Öğrenci ve sınıf yönetimi', description: 'Kurum yöneticisi kendi sınıf ve öğrencilerini ekler, düzenler, siler' },
  { key: 'manage_teachers', title: 'Öğretmen yönetimi', description: 'Kurum yöneticisi kendi öğretmenlerini ekler, siler ve onlara sınıf yetkisi verir' },
  { key: 'deneme', title: 'Deneme Analizi', description: 'Kurum yöneticisi optik sonuçlarını yükler, karne ve kazanım analizi çıkarır (yalnızca kurum yöneticileri)' },
  // Aşama 242: yalnız açıldığı kurumda menüde ve ana sayfada görünür (Müdür / Müdür Yrd. yükler, herkes okur)
  // Aşama 728: açıklama bugünkü işleri anlatır; kapatınca nelerin durduğu da yazar (ayrı onay penceresi yok)
  { key: 'akademik_takvim', title: 'Akademik takvim', description: 'Yıllık okul etkinlikleri (elle veya Excel); zümreye hatırlatma ve yapıldı takibi. Kapatınca hatırlatmalar ve talepten takvime aktarım da durur' },
  // Aşama 367: kapatınca bütün açık veli bağlantıları hemen geçersiz olur (veritabanı tetiği)
  // Aşama 380: ders bağımsız; kazanıma bağlı soru bankası ve sınıf oyunları (varsayılan kapalı)
  { key: 'oyun', title: 'Oyunlar', description: 'Kazanıma bağlı soru bankası ve sınıf oyunları (öğretmen ve idare hazırlar)' },
  // Aşama 430: idare haftalık ders planlarını toplu yükler, plan o derse o düzeyde giren öğretmene gider (varsayılan kapalı)
  // Aşama 408: sınıf öğretmeni velileri her ay arar ve kaydeder; notları yalnız yazan, idare ve yönlendirilen rehberlik görür (varsayılan kapalı)
  { key: 'veli_iletisim', title: 'Veli iletişimi', description: 'Aylık veli araması: sınıf öğretmeni arar, kaydeder, idareye ya da rehberliğe yönlendirir' },
  // Aşama 456: öğretmen talep yazar (satın alma, arıza, etkinlik, gezi), idare onaylar, satın alma birimine e-posta gider; yalnız çoklu kurum (varsayılan kapalı)
  { key: 'talep', title: 'Talepler', description: 'Öğretmen talep formu: satın alma, arıza, etkinlik, gezi; idare onaylar, satın alma birimine iletilir (yalnız çoklu kurum)' },
  // Aşama 490: farklı sınıflardan öğrenciler tek grupta; yalnız deneme ve soru çözümü izlenir, yoklama / ders / etüt yok (varsayılan kapalı)
  // Aşama 753: bursluluk sınavı (aday, salon, giriş belgesi, sonuç, burs kararı) + İOKBS takibi; idare ve ölçme (varsayılan kapalı)
  { key: 'bursluluk', title: 'Bursluluk', description: 'Bursluluk sınavı: aday kaydı, salon, giriş belgesi, sonuç ve burs kararı; İOKBS takibi (yalnız çoklu kurum)' },
  { key: 'kocluk', title: 'Koçluk grupları', description: 'Farklı sınıflardan öğrencileri tek grupta toplar; yalnız deneme sonuçları ve soru çözümü izlenir (yoklama, ders, etüt yok)' },
  { key: 'haftam', title: 'Haftam', description: 'Haftalık ders planı: idare toplu yükler, öğretmen ders ders adım adım rehber ve tahtada ders görür' },
  { key: 'veli', title: 'Veli görünümü', description: 'Velilere yalnız okunur haftalık özet bağlantısı (SMS / e-posta); kapatınca açık bağlantılar geçersiz olur' },
];
/** Aşama 258: bireysel hesapta veritabanının sabit tuttuğu bölümler (öğretmen yönetimi kapalı, öğrenci yönetimi açık) */
const BIREYSEL_SABIT_MODULLER: KurumModule[] = ['manage_teachers', 'manage_students'];
/** Aşama 258: ekranda açılıp kapatılabilen bölümler (bireysel hesapta sabit olanlar listelenmez) */
export const kurumModulListesi = (bireysel: boolean) => (bireysel ? KURUM_MODULES.filter((m) => !BIREYSEL_SABIT_MODULLER.includes(m.key)) : KURUM_MODULES);
/** Aşama 258: kurum türü. 'bireysel' = tek öğretmenli koçluk hesabı (sql/258) */
export type KurumTur = 'kurum' | 'bireysel';

/** Aşama 259: sistem sahibinin kendi panelinde (yönetim merkezi) açık sekmeler
 *  Aşama 321: Öğrenciler geri açıldı: kendi sınıflarını (ör. 7/A) açar; Yönetim > kurum > Bölümler'de tikle kuruma ve
 *  bireysel hesaplara aynı anda açar (kurum_class_grants). Ders işleri (ödev, etüt…) kendi panelde yine kapalı. */
export const SISTEM_SAHIBI_SEKMELERI: TeacherTabType[] = ['home', 'students', 'user_management', 'deneme'];

export const TAB_MODULES: Partial<Record<TeacherTabType, KurumModule>> = {
  homework: 'homework',
  etuts: 'etut',
  question_tracking: 'questions',
  grades: 'grades',
  messages: 'messages',
  archive: 'archive',
};

export interface MyKurumState {
  loaded: boolean;
  supported: boolean; // 17 numaralı SQL çalıştırıldı mı
  head: boolean;
  kurumId: string | null;
  kurumName: string;
  kurumAdmin: boolean;
  modules: Partial<Record<KurumModule, boolean>>;
  grantedClassIds: string[];
  /** Aşama 82: kurumda rol yetkileri açık mı, oturumdaki kişinin rolleri, rol ayarları, kurum logosu, kurum maili */
  rolesEnabled: boolean;
  roles: string[];
  roleSettings: { rehberlik_ogrenci_ekle?: boolean; olcme_ogrenci_ekle?: boolean; idare_ders_verir?: boolean };
  logo: string;
  hasMail: boolean;
  /** Aşama 83: kişiye özel bölüm izinleri (rolden bağımsız açılan / kapatılan bölümler) */
  sections: { allow: string[]; deny: string[] };
  /** Aşama 158: "Açılan sınıflara giriş bilgisi" anahtarı (kurumlar.grant_cred); null = henüz bilinmiyor (158 SQL'i yok / tam okuma) */
  grantCred: boolean | null;
  /** Aşama 161: "Açılan sınıflarda sınıf değiştirme" anahtarı (kurumlar.grant_move); null = henüz bilinmiyor (161 SQL'i yok / tam okuma) */
  grantMove: boolean | null;
  /** Aşama 258: 'bireysel' = tek öğretmenli koçluk hesabı (my_kurum.kurum_tur; 258 SQL'i yoksa 'kurum') */
  tur: KurumTur;
  /** Aşama 434: oturumdaki Müdür Yardımcısının KAPALI görev alanları (my_kurum.alan_kapali; veritabanındaki idare_alan_kapali ile aynı) */
  alanKapali: string[];
  /** Aşama 459: oturumdaki kişinin takip ettiği sınıf düzeyleri (my_kurum.takip_duzey; boş = tüm okul). Yalnız Müdür Yrd. ve Rehberlikte kullanılır. */
  takipDuzey: number[];
}
export const EMPTY_KURUM_STATE: MyKurumState = {
  loaded: false,
  supported: true,
  head: false,
  kurumId: null,
  kurumName: '',
  kurumAdmin: false,
  modules: {},
  grantedClassIds: [],
  rolesEnabled: false,
  roles: [],
  roleSettings: {},
  logo: '',
  hasMail: false,
  sections: { allow: [], deny: [] },
  grantCred: null,
  grantMove: null,
  tur: 'kurum',
  alanKapali: [],
  takipDuzey: [],
};
export const MY_KURUM_KEY = 'edu_my_kurum_v1';
// Aşama 243 / 257: PORTAL SEÇİMİ. Kurumda birden çok görevi olan kişi (ör. Öğretmen + Rehberlik, Öğretmen + Ölçme,
// İdare + Öğretmen, Kurum yöneticisi + Öğretmen) girişte hangi portalda çalışacağını seçer. Portal yalnız GÖRÜNÜMÜ daraltır
// (menü, ana sayfa, listeler: o portalın rolleriyle); veritabanı yetkisi kişinin bütün rolleridir.
export type PortalKod = 'idare' | 'rehberlik' | 'olcme' | 'ogretmen' | 'etut' | 'yonetici';
export const PORTAL_ADI: Record<PortalKod, string> = {
  idare: 'İdare',
  rehberlik: 'Rehberlik',
  olcme: 'Ölçme Değerlendirme',
  ogretmen: 'Öğretmen',
  etut: 'Etüt Öğretmeni',
  yonetici: 'Kurum yöneticisi',
};
/** Aşama 257: her portalda geçerli roller (yonetici: hepsi). Sıra = seçim ekranındaki sıra */
export const PORTAL_ROLLERI: Record<PortalKod, readonly string[] | null> = {
  idare: ['mudur', 'mudur_yardimcisi'],
  rehberlik: ['rehberlik'],
  olcme: ['olcme_degerlendirme'],
  ogretmen: ['ogretmen', 'zumre_baskani', 'etut_ogretmeni'],
  etut: ['etut_ogretmeni'],
  yonetici: null,
};
export const PORTAL_KEY = 'edu_portal_v1'; // sessionStorage: bu sekmedeki seçim {tid, p}
export const PORTAL_TERCIH_KEY = 'edu_portal_tercih_v1:'; // localStorage: "seçimimi hatırla" (kişi kimliğiyle)
const PORTAL_KODLARI = Object.keys(PORTAL_ROLLERI) as PortalKod[];
export function loadPortalSecim(): { tid: string; p: PortalKod } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(PORTAL_KEY) || 'null');
    return v && typeof v.tid === 'string' && PORTAL_KODLARI.includes(v.p) ? v : null;
  } catch {
    return null;
  }
}
// Aşama 473b: portal seçimi artık geçerli değilse (rol alındı, "Rol yetkileri" kapandı, başka kişi) sekmedeki kayıt silinir.
// Aksi hâlde veritabanına giden x-portal başlığı eski portalla sürer ve kişi o sekmede hiçbir şey göremez.
// Kurum bilgisi gelmeden (yükleniyor) silinmez: sayfa yenilenince seçim kaybolmasın.
export function portalKaydiBayatMi(p: PortalKod | null, rol: string | undefined, kurumYuklendi: boolean): boolean {
  return !p && rol === 'teacher' && kurumYuklendi;
}
export function loadMyKurumCache(): Partial<MyKurumState> {
  try {
    const raw = sessionStorage.getItem(MY_KURUM_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

// Aşama 319: kurum bilgisi RPC yanıtının çözülmesi (dataService.ts'ten kelimesi kelimesine)
export function parseKurumRpc(data: any, key: string): any {
  let d: any = data;
  if (Array.isArray(d)) d = d[0] && typeof d[0] === 'object' && key in d[0] ? d[0][key] : d[0];
  else if (d && typeof d === 'object' && key in d && typeof d[key] === 'object') d = d[key];
  return d || {};
}

export function kurumStateFrom(d: any, logo: string): MyKurumState {
  return {
    loaded: true,
    supported: true,
    head: !!d.head,
    kurumId: d.kurum_id || null,
    kurumName: d.kurum_name || '',
    kurumAdmin: !!d.kurum_admin,
    modules: d.modules && typeof d.modules === 'object' ? d.modules : {},
    grantedClassIds: Array.isArray(d.granted_class_ids) ? d.granted_class_ids.map(String) : [],
    rolesEnabled: d.roles_enabled === true,
    roles: Array.isArray(d.roles) ? d.roles.map(String) : [],
    roleSettings: d.role_settings && typeof d.role_settings === 'object' ? d.role_settings : {},
    logo,
    hasMail: d.has_mail === true,
    sections: {
      allow: Array.isArray(d.sections?.allow) ? d.sections.allow.map(String) : [],
      deny: Array.isArray(d.sections?.deny) ? d.sections.deny.map(String) : [],
    },
    grantCred: typeof d.grant_cred === 'boolean' ? d.grant_cred : null, // Aşama 158 (my_kurum_state)
    grantMove: typeof d.grant_move === 'boolean' ? d.grant_move : null, // Aşama 161 (my_kurum_state)
    tur: d.kurum_tur === 'bireysel' ? 'bireysel' : 'kurum', // Aşama 258
    alanKapali: Array.isArray(d.alan_kapali) ? d.alan_kapali.map(String) : [], // Aşama 434 (434 SQL'i yoksa boş = hepsi açık)
    takipDuzey: Array.isArray(d.takip_duzey) ? d.takip_duzey.map(Number).filter((n: number) => n >= 1 && n <= 12) : [], // Aşama 459 (SQL yoksa boş = tüm okul)
  };
}

/** Görünürlüğü belirleyen kurum bilgileri (rol, bölüm izni, modül, rol anahtarı, yönetici) */
export function kurumAccessKey(k: MyKurumState): string {
  return JSON.stringify([k.head, k.kurumId, k.kurumAdmin, k.rolesEnabled, [...(k.roles || [])].sort(), k.sections, k.modules, k.grantedClassIds, k.roleSettings, k.tur, k.alanKapali || [], k.takipDuzey || []]); // Aşama 434: alan değişince ekran güncellenir · Aşama 459: takip düzeyi de
}
