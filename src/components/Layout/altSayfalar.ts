// ============================================================================
// Aşama 448: BÖLÜMLERİN ALT SAYFALARI — tek kaynak.
// Sol menü (simgenin altında açılan grup), tablet üst sırası (açılır liste) ve telefon alt menüsü (levha) alt sayfaları
// buradan okur. Sayfanın üstündeki sekme düğmeleri kaldırıldı; sayfa seçili alt sayfayı kendi geçmiş anahtarından
// (useHistoryState) okur, menü aynı anahtara yazar (altSayfaIste). Koşullar sayfanın kendi koşullarıyla aynı
// dataService işlevleridir: kapalı / yetkisiz alt sayfa hiçbir yerde çizilmez.
// Aşama 462: Veli İletişimi de burada; alt sayfaları sunucudaki özetten gelir (lib/veliSekme.ts son bilinen liste).
// ============================================================================
import type { TeacherTabType } from '../../types';
import { dataService } from '../../services/dataService';
import { altSayfaIste, guncelDeger } from '../../lib/useHistoryState';
import { VELI_SEKME_AD, VELI_SEKME_ANAHTARI, veliMenuSekmeleri, veliMenuYukle } from '../../lib/veliSekme';

export interface AltSayfa {
  id: string;
  title: string;
  baslik?: boolean; // Aşama 457: menü grubunda bölüm başlığı (tıklanmaz)
  tek?: boolean; // Aşama 457: menü grubunda alt sayfası olmayan bölüm (tek satır)
}

interface Tanim {
  anahtar: string;
  ilk: string; // sayfa hiç açılmadıysa seçili sayılan
  sayfalar: () => Array<AltSayfa | false>;
  ek?: Record<string, unknown>; // alt sayfa değişince birlikte sıfırlanan anahtarlar
}

const yonetimKurum = (): Array<AltSayfa | false> => {
  const bireysel = dataService.getMyKurum().tur === 'bireysel';
  const ders = dataService.idareAlan('ders') || dataService.idareAlan('devam');
  const hepsi: Array<AltSayfa & { bireysel?: boolean }> = [
    { id: 'genel', title: 'Genel', bireysel: true },
    { id: 'ogretmen', title: 'Öğretmenler' },
    { id: 'ogrenci', title: 'Öğrenciler', bireysel: true },
    { id: 'roller', title: 'Roller ve yetkiler' },
    { id: 'bolumler', title: 'Bölümler ve sınıflar', bireysel: true },
    { id: 'dersler', title: 'Ders programı' },
    { id: 'yil', title: 'Eğitim yılı', bireysel: true },
    { id: 'gecmis', title: 'İşlem geçmişi' },
  ];
  return hepsi.map((x) => (bireysel && !x.bireysel) || (x.id === 'dersler' && !ders) ? false : { id: x.id, title: x.title });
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
      { id: 'tracker', title: 'Ödev kontrol' },
      { id: 'all', title: 'Tüm ödevler' },
      { id: 'plan', title: 'Haftalık plan' },
    ],
  }),
  etuts: () => ({
    anahtar: 'etut.view',
    ilk: 'calendar',
    sayfalar: () => [
      { id: 'calendar', title: 'Haftalık takvim' },
      { id: 'cards', title: 'Liste' },
      { id: 'attendance', title: 'Yoklama' },
      dataService.seesAllEtuts() && { id: 'takip', title: 'Takip' },
    ],
  }),
  messages: () => ({
    anahtar: 'messages.section',
    ilk: 'inbox',
    sayfalar: () => [
      { id: 'inbox', title: 'Gelen' },
      dataService.canSeeEtutNotesTab() && { id: 'etutNotes', title: 'Etüt notları' },
      { id: 'announce', title: 'Duyuru gönder' },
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
        { id: 'program', title: idare ? 'Programım' : 'Program' },
        dataService.canUseNotlar() && { id: 'notlar', title: 'Notlar' },
      ],
    };
  },
  // Aşama 456: Taleplerim her öğretmende; Gelen talepler yalnız idarede (talepIdare: SQL talep_gelen ile aynı kural)
  talepler: () => ({
    anahtar: 'talep.sekme',
    ilk: 'taleplerim',
    sayfalar: () => [{ id: 'taleplerim', title: 'Taleplerim' }, dataService.talepIdare() && { id: 'gelen', title: 'Gelen talepler' }],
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
      { id: 'ogrenciler', title: 'Öğrenciler' },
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
          sayfalar: () => [
            { id: 'kurumlar', title: 'Kurumlar' },
            { id: 'bildirim', title: 'Bildirim ve SMS' },
            { id: 'yedek', title: 'Yedek ve bakım' },
            { id: 'kendi', title: 'Kendi alanım' },
          ],
        }
      : { anahtar: 'yonetim.alt', ilk: 'ogrenci', sayfalar: yonetimKurum },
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
  const liste = t.sayfalar().filter((x): x is AltSayfa => !!x);
  if (liste.length < 2) return null;
  const g = guncelDeger(t.anahtar);
  const secili = typeof g === 'string' && liste.some((x) => x.id === g) ? g : liste.some((x) => x.id === t.ilk) ? t.ilk : liste[0].id;
  return {
    liste,
    secili,
    sec: (id) => {
      for (const [k, v] of Object.entries(t.ek || {})) altSayfaIste(k, v);
      altSayfaIste(t.anahtar, id);
    },
  };
}

/** Sayfa başlığı için seçili alt sayfanın adı (yoksa undefined) */
export function altSayfaAdi(tab: TeacherTabType, id: string): string | undefined {
  const t = TANIMLAR[tab]?.();
  const x = t?.sayfalar().find((s) => s && s.id === id);
  return x ? x.title : undefined;
}
