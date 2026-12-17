// ============================================================================
// Aşama 448: BÖLÜMLERİN ALT SAYFALARI — tek kaynak.
// Sol menü (simgenin altında açılan grup), tablet üst sırası (açılır liste) ve telefon alt menüsü (levha) alt sayfaları
// buradan okur. Sayfanın üstündeki sekme düğmeleri kaldırıldı; sayfa seçili alt sayfayı kendi geçmiş anahtarından
// (useHistoryState) okur, menü aynı anahtara yazar (altSayfaIste). Koşullar sayfanın kendi koşullarıyla aynı
// dataService işlevleridir: kapalı / yetkisiz alt sayfa hiçbir yerde çizilmez.
// Aşama 571: adlar sadeleşti (Ödev kontrolü, Etüt listesi, Gelen mesajlar, Ders programım, Kurum ayarları…), sayfa başlıkları altSayfaAdi ile buradan okunur.
// Aşama 462: Veli İletişimi de burada; alt sayfaları sunucudaki özetten gelir (lib/veliSekme.ts son bilinen liste).
// ============================================================================
import type { TeacherTabType } from '../../types';
import { dataService } from '../../services/dataService';
import { altSayfaIste, guncelDeger } from '../../lib/useHistoryState';
import { baslikYaz } from '../../lib/baslik';
import { gorulmemisEtutNotuSayisi } from '../Teacher/etutNotlari';
import { VELI_SEKME_AD, VELI_SEKME_ANAHTARI, veliMenuSekmeleri, veliMenuYukle } from '../../lib/veliSekme';

export interface AltSayfa {
  id: string;
  title: string;
  baslik?: boolean; // Aşama 457: menü grubunda bölüm başlığı (tıklanmaz)
  tek?: boolean; // Aşama 457: menü grubunda alt sayfası olmayan bölüm (tek satır)
  yeni?: () => number; // Aşama 732: bekleyen (okunmamış) sayısı; menü açılınca okunur, rozetle aynı kaynak
}

interface Tanim {
  anahtar: string;
  ilk: string; // sayfa hiç açılmadıysa seçili sayılan
  sayfalar: () => Array<AltSayfa | false>;
  ek?: Record<string, unknown>; // alt sayfa değişince birlikte sıfırlanan anahtarlar
}

/** Aşama 571: Yönetim › kurum alt sayfalarının adları tek kaynak (menü + YonetimSayfasi başlık ve düğmeleri) */
export const YONETIM_KURUM_AD = {
  genel: 'Kurum ayarları',
  ogretmen: 'Öğretmen hesapları',
  ogrenci: 'Öğrenci hesapları',
  roller: 'Roller ve yetkiler',
  bolumler: 'Açık bölümler',
  dersler: 'Program kurulumu',
  yil: 'Eğitim yılı',
  gecmis: 'İşlem geçmişi',
  guvenlik: 'Güvenlik', // Aşama 668: giriş güvenliği, kilitler, iki adım durumu
} as const;
/** Aşama 571: sistem sahibinin Yönetim alt sayfaları (menü + sayfa başlığı) */
// Aşama 668: Güvenlik ayrı bölüm (giriş güvenliği Bildirim'den, iki adım Yedek ve bakım'dan buraya)
export const YONETIM_UST_AD = { kurumlar: 'Kurumlar', bildirim: 'Bildirim ve SMS', guvenlik: 'Güvenlik', yedek: 'Yedek ve bakım', kendi: 'Kendi alanım' } as const;

/** Aşama 668: kurum yöneticisinin Yönetim menüsü konu gruplarında (başlık tıklanmaz; kimlikler eskisiyle aynı) */
export const YONETIM_KURUM_GRUPLARI: Array<{ baslik: string; sayfalar: Array<keyof typeof YONETIM_KURUM_AD> }> = [
  { baslik: 'Kişiler', sayfalar: ['ogretmen', 'ogrenci', 'roller'] },
  { baslik: 'Okul', sayfalar: ['dersler', 'yil'] },
  { baslik: 'Ayarlar', sayfalar: ['genel', 'bolumler', 'guvenlik'] },
  { baslik: 'Kayıtlar', sayfalar: ['gecmis'] },
];

const yonetimKurum = (): Array<AltSayfa | false> => {
  const bireysel = dataService.getMyKurum().tur === 'bireysel';
  const ders = dataService.idareAlan('ders') || dataService.idareAlan('devam');
  const BIREYSEL = ['genel', 'ogrenci', 'bolumler', 'yil'];
  const gorunur = (id: keyof typeof YONETIM_KURUM_AD) => !((bireysel && !BIREYSEL.includes(id)) || (id === 'dersler' && !ders));
  // Aşama 668: gruplu; içi boş kalan grubun başlığı çizilmez
  const out: AltSayfa[] = [];
  for (const g of YONETIM_KURUM_GRUPLARI) {
    const ic = g.sayfalar.filter(gorunur);
    if (!ic.length) continue;
    out.push({ id: `#${g.baslik}`, title: g.baslik, baslik: true });
    ic.forEach((id) => out.push({ id, title: YONETIM_KURUM_AD[id] }));
  }
  return out;
};

const TANIMLAR: Partial<Record<TeacherTabType, () => Tanim>> = {
  students: () => ({
    anahtar: 'students.tab',
    ilk: 'students',
    sayfalar: () => [
      { id: 'students', title: 'Öğrenciler' },
      { id: 'classes', title: 'Sınıflar' },
      dataService.canKisilerOgretmen() && { id: 'teachers', title: 'Öğretmenler' },
      dataService.canZumreler() && { id: 'zumreler', title: 'Zümreler' },
      dataService.canKocluk() && { id: 'kocluk', title: 'Koçluk grupları' }, // Aşama 490
    ],
  }),
  homework: () => ({
    anahtar: 'hw.tab',
    ilk: 'tracker',
    sayfalar: () => [
      { id: 'tracker', title: 'Ödev kontrolü' },
      { id: 'all', title: 'Tüm ödevler' },
      { id: 'plan', title: 'Haftalık plan' },
    ],
  }),
  etuts: () => ({
    anahtar: 'etut.view',
    ilk: 'calendar',
    sayfalar: () => [
      { id: 'calendar', title: 'Haftalık takvim' },
      { id: 'cards', title: 'Etüt listesi' },
      { id: 'attendance', title: 'Yoklama' },
      dataService.seesAllEtuts() && { id: 'takip', title: 'Katılım takibi' },
    ],
  }),
  messages: () => ({
    anahtar: 'messages.section',
    ilk: 'inbox',
    sayfalar: () => [
      // Aşama 732: menüde hangi alt sayfada kaç yeni olduğu görünür; toplamları İletişim rozetidir (App unreadMessagesCount)
      { id: 'inbox', title: 'Gelen mesajlar', yeni: () => dataService.okunmamisMesajlar().length },
      dataService.canSeeEtutNotesTab() && { id: 'etutNotes', title: 'Etüt notları', yeni: () => gorulmemisEtutNotuSayisi() },
      { id: 'announce', title: 'Öğrenci duyurusu' },
      dataService.canSendParentAnnouncements() && { id: 'parents', title: 'Veli duyurusu' },
    ],
  }),
  grades: () => {
    const idare = dataService.showsKurumOzeti();
    return {
      anahtar: 'dersler.bolum',
      ilk: idare ? 'okul' : 'program',
      sayfalar: () => [
        idare && { id: 'okul', title: 'Okul geneli' },
        { id: 'program', title: 'Ders programım' },
        dataService.canUseNotlar() && { id: 'notlar', title: 'Sınav notları' },
      ],
    };
  },
  // Aşama 456: Taleplerim her öğretmende; Gelen talepler yalnız idarede (talepIdare: SQL talep_gelen ile aynı kural)
  talepler: () => ({
    anahtar: 'talep.sekme',
    ilk: 'taleplerim',
    sayfalar: () => [{ id: 'taleplerim', title: 'Taleplerim' }, dataService.talepIdare() && { id: 'gelen', title: 'Gelen talepler' }],
  }),
  // Aşama 753: Bursluluk alt sayfaları (yalnız idare ve ölçme; dataService.burslulukYetkili, SQL burs_yetkili ile aynı kural)
  bursluluk: () => ({
    anahtar: 'burs.sekme',
    ilk: 'sinavlar',
    sayfalar: () => [
      { id: 'sinavlar', title: 'Sınavlar' },
      { id: 'adaylar', title: 'Adaylar' },
      { id: 'salonlar', title: 'Salonlar' },
      { id: 'belgeler', title: 'Belgeler' }, // Aşama 754
      { id: 'gun', title: 'Sınav günü' }, // Aşama 754
      { id: 'sonuclar', title: 'Sonuçlar' }, // Aşama 758
      { id: 'kayit', title: 'Kayıt takibi' }, // Aşama 761
      { id: 'iokbs', title: 'İOKBS' }, // Aşama 759
      { id: 'raporlar', title: 'Raporlar' }, // Aşama 759
    ],
  }),
  // Aşama 462: liste henüz okunmadıysa menü alt sayfa açmaz ve arkada okunur (sonraki açılışta görünür)
  veli_iletisim: () => {
    const l = veliMenuSekmeleri();
    if (!l && dataService.canUseTab('veli_iletisim')) void veliMenuYukle();
    return {
      anahtar: VELI_SEKME_ANAHTARI,
      ilk: l?.[0] || 'sinifim',
      sayfalar: () => (l || []).map((id) => ({ id, title: VELI_SEKME_AD[id] })),
    };
  },
  haftam: () => ({
    anahtar: 'haftam.sekme',
    ilk: 'planlarim',
    // Plan dağıtımı yalnız idarede; öğretmende tek sayfa kalır (alt menü açılmaz)
    sayfalar: () => [{ id: 'planlarim', title: 'Planlarım' }, dataService.isKurumAdmin() && { id: 'dagitim', title: 'Plan dağıtımı' }],
  }),
  oyunlar: () => ({
    anahtar: 'oyun.sekme',
    ilk: 'oyunlarim',
    sayfalar: () => [
      { id: 'oyunlarim', title: 'Oyunlarım' },
      { id: 'ogrenciler', title: 'Öğrenci gelişimi' },
      { id: 'turnuva', title: 'Turnuvalar' },
      { id: 'banka', title: 'Soru bankası' },
    ],
  }),
  deneme: () => ({
    anahtar: 'deneme.tab',
    ilk: 'denemeler',
    ek: { 'deneme.view': { kind: 'list' } },
    sayfalar: () => [
      { id: 'denemeler', title: 'Denemeler' },
      { id: 'karne', title: 'Karneler' },
      (!dataService.isPlainDenemeViewer() || !dataService.roleEtutOnly()) && { id: 'etut', title: 'Etüt yönlendirme' },
      dataService.canManageDeneme() && { id: 'kazanim', title: 'Kazanım bankası' },
    ],
  }),
  user_management: () =>
    dataService.isHeadAdmin()
      ? {
          anahtar: 'yonetim.ust',
          ilk: 'kurumlar',
          sayfalar: () => (Object.keys(YONETIM_UST_AD) as Array<keyof typeof YONETIM_UST_AD>).map((id) => ({ id, title: YONETIM_UST_AD[id] })),
        }
      : { anahtar: 'yonetim.alt', ilk: 'ogretmen', sayfalar: yonetimKurum }, // Aşama 668: ilk sayfa Öğretmen hesapları
};

export interface AltSayfaGrubu {
  liste: AltSayfa[];
  secili: string;
  sec: (id: string) => void;
}

/** Bölümün görünen alt sayfaları (iki ve daha fazlaysa); tek alt sayfa ya da tanım yoksa null */
export function altSayfaGrubu(tab: TeacherTabType): AltSayfaGrubu | null {
  const t = TANIMLAR[tab]?.();
  if (!t) return null;
  // Aşama 571: menüde alt sayfa adları sayfa başlığıyla aynı yazımda (baslikYaz; sayfa başlığı PageHeader'da aynı kuralla yazılır)
  const liste = t.sayfalar().filter((x): x is AltSayfa => !!x).map((x) => ({ ...x, title: baslikYaz(x.title) }));
  if (liste.filter((x) => !x.baslik).length < 2) return null; // Aşama 668: başlıklar sayılmaz
  const g = guncelDeger(t.anahtar);
  // Aşama 668: başlık satırı (baslik) seçilemez
  const sayfa = (id: unknown) => typeof id === 'string' && liste.some((x) => x.id === id && !x.baslik);
  const secili = sayfa(g) ? (g as string) : sayfa(t.ilk) ? t.ilk : (liste.find((x) => !x.baslik) || liste[0]).id;
  return {
    liste,
    secili,
    sec: (id) => {
      for (const [k, v] of Object.entries(t.ek || {})) altSayfaIste(k, v);
      altSayfaIste(t.anahtar, id);
    },
  };
}

/** Sayfa başlığı için seçili alt sayfanın adı (yoksa undefined). Aşama 571: sayfalar başlığı buradan okur (adlar tek kaynak) */
export function altSayfaAdi(tab: TeacherTabType, id: string): string | undefined {
  const t = TANIMLAR[tab]?.();
  const x = t?.sayfalar().find((s) => s && s.id === id);
  return x ? x.title : undefined;
}
