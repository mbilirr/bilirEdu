// ============================================================================
// Aşama 307: İŞLEM GEÇMİŞİ — kim, neyi, ne zaman değiştirdi (not, günlük yoklama, ders yoklaması, öğrenci bilgisi)
// Kayıtları veritabanı tetikleri yazar (sql/307); burada yalnız okuma ve ekranda okunacak yazıya çevirme var.
// Okuma yalnız kurum yöneticisine (rol yetkileri açıkken müdür / müdür yrd.) ve yalnız kendi kurumuna açıktır.
// ============================================================================
import { supabase } from '../lib/supabase';
import { agHatasiMi, baglantiNedeni } from '../lib/baglanti';
import { KURUM_MODULES } from './kurumTanimlari';
import { alanLabel, permLabel, PERM_PREFIX, roleLabel, sectionLabel } from '../lib/teacherRoles';

// Aşama 345: 'sifre' = ilk giriş şifresi görüntülendi (islem 'gor'); kaydı sql/345 işlevleri yazar
// Aşama 660: 'kullanici' (öğretmen hesabı), 'rol' (unvan, bölüm, izin, görev alanı), 'ayar' (kurum ayarı); süzgeçte üçü 'yonetim'
export type GecmisTur = 'not' | 'yoklama' | 'ders_yoklama' | 'ogrenci' | 'sifre' | 'kullanici' | 'rol' | 'ayar';
export type GecmisSuzgec = GecmisTur | 'yonetim';
export type GecmisIslem = 'ekle' | 'degistir' | 'sil' | 'gor';

export interface GecmisSatir {
  zaman: string;
  /** sayfalama anahtarı: 1 = işlem geçmişi tablosu, 2 = ders yoklaması geçmişi; kid o tablodaki sıra numarası */
  kaynak: number;
  kid: number;
  tur: GecmisTur;
  islem: GecmisIslem;
  ogrenciId: string | null;
  ogrenciAd: string;
  sinifAd: string;
  kimAd: string;
  ayrinti: Record<string, any>;
}

export const GECMIS_SAYFA = 50;

/** `once`: bir önceki sayfanın son satırı (ondan eskiler okunur) */
export async function islemGecmisiOku(f: { tur?: GecmisSuzgec | null; ogrenciId?: string | null; gun: number; once?: GecmisSatir | null }): Promise<GecmisSatir[]> {
  const { data, error } = await supabase.rpc('islem_gecmisi_oku', {
    p_tur: f.tur || null,
    p_ogrenci: f.ogrenciId || null,
    p_gun: f.gun,
    p_once: f.once?.zaman || null,
    p_once_kaynak: f.once ? f.once.kaynak : null,
    p_once_id: f.once ? f.once.kid : null,
    p_limit: GECMIS_SAYFA,
  });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error('İşlem geçmişi kurulmamış: 307 numaralı SQL çalıştırılmalı.');
    if (error.code === '42501') throw new Error(error.message || 'İşlem geçmişini yalnız kurum yöneticisi görür.');
    if (agHatasiMi(error)) throw new Error(baglantiNedeni());
    throw new Error('İşlem geçmişi okunamadı.');
  }
  return ((data || []) as any[]).map((r) => ({
    zaman: String(r.zaman || ''),
    kaynak: Number(r.kaynak) || 0,
    kid: Number(r.kid) || 0,
    tur: r.tur as GecmisTur,
    islem: r.islem as GecmisIslem,
    ogrenciId: r.ogrenci_id ? String(r.ogrenci_id) : null,
    ogrenciAd: String(r.ogrenci_ad || ''),
    sinifAd: String(r.sinif_ad || ''),
    kimAd: String(r.kim_ad || ''),
    ayrinti: r.ayrinti && typeof r.ayrinti === 'object' ? r.ayrinti : {},
  }));
}

// ---------------------------------------------------------------- ekranda okunacak yazı
const DURUM: Record<string, string> = { present: 'Geldi', absent: 'Gelmedi', late: 'Geç', excused: 'İzinli' };
const OGRENCI_DURUM: Record<string, string> = { active: 'Aktif', inactive: 'Pasif', suspended: 'Askıda' };
const CINSIYET: Record<string, string> = { K: 'Kız', E: 'Erkek' };
const GIZLI: Record<string, string> = { telefon: 'telefon', eposta: 'e-posta', veli: 'veli bilgisi', tc: 'TC' };
const AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

/** "2026-11-17" → "17 Kas" */
export function kisaTarih(v: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
  return m ? `${Number(m[3])} ${AY[Number(m[2]) - 1] || ''}`.trim() : String(v || '');
}
const sayi = (v: unknown) => {
  const n = Number(v);
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? '—' : n.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
};
const durum = (v: unknown) => (v ? DURUM[String(v)] || String(v) : '—');
const ok = (a: string, b: string) => `${a} → ${b}`;
const ad = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

// Aşama 660: yönetim kayıtlarının yazısı
const OGRETMEN_DURUM: Record<string, string> = { approved: 'Etkin', pending: 'Onay bekliyor', suspended: 'Askıda' };
const evetHayir = (v: unknown) => (v === true ? 'açık' : v === false ? 'kapalı' : '—');
const bolumAdi = (k: string) => (k.startsWith(PERM_PREFIX) ? permLabel(k.slice(PERM_PREFIX.length)) : sectionLabel(k));
const modulAdi = (k: string) => KURUM_MODULES.find((m) => m.key === k)?.title || k;
const liste = (v: unknown, f: (k: string) => string) => (Array.isArray(v) ? v.map((k) => f(String(k))).join(', ') : '');
const DIGER: Record<string, string> = { rol_ayarlari: 'rol ayarları', logo: 'logo', veli_ayar: 'veli görünümü ayarı', sinif_paylasim: 'sınıf paylaşımı' };

function yonetimMetni(s: GecmisSatir): string {
  const a = s.ayrinti || {};
  const d = (a.degisen || {}) as Record<string, any>;
  if (s.tur === 'kullanici') {
    if (s.islem === 'ekle') return `Öğretmen hesabı eklendi${a.kullanici_adi ? ` (${a.kullanici_adi})` : ''}${a.yonetici ? ' · kurum yöneticisi' : ''}`;
    if (s.islem === 'sil') return `Öğretmen hesabı silindi${a.kullanici_adi ? ` (${a.kullanici_adi})` : ''}`;
    const parca: string[] = [];
    if (d.yonetici) parca.push(d.yonetici[1] ? 'kurum yöneticisi yapıldı' : 'kurum yöneticiliği kaldırıldı');
    if (d.durum) parca.push(`durum ${ok(OGRETMEN_DURUM[String(d.durum[0])] || ad(d.durum[0]), OGRETMEN_DURUM[String(d.durum[1])] || ad(d.durum[1]))}`);
    if (d.kullanici_adi) parca.push(`kullanıcı adı ${ok(ad(d.kullanici_adi[0]), ad(d.kullanici_adi[1]))}`);
    if (d.ad) parca.push(`ad ${ok(ad(d.ad[0]), ad(d.ad[1]))}`);
    if (d.brans) parca.push(`branş ${ok(ad(d.brans[0]), ad(d.brans[1]))}`);
    if (d.kurum) parca.push('kurumu değişti');
    const gizli = (Array.isArray(a.gizli) ? a.gizli : []).map((k: string) => (k === 'giris_hesabi' ? 'giriş hesabı' : GIZLI[k] || k));
    if (gizli.length) parca.push(`${gizli.join(', ')} değişti`);
    return `Öğretmen hesabı değişti: ${parca.join(', ') || 'kayıt güncellendi'}`;
  }
  if (s.tur === 'rol') {
    if (a.ne === 'unvan') return `${s.islem === 'sil' ? 'Unvan kaldırıldı' : 'Unvan verildi'}: ${roleLabel(String(a.rol || ''))}`;
    const parca: string[] = [];
    if (a.ne === 'gorev_alani') {
      if (Array.isArray(a.kapanan) && a.kapanan.length) parca.push(`kapatıldı: ${liste(a.kapanan, alanLabel)}`);
      if (Array.isArray(a.acilan) && a.acilan.length) parca.push(`açıldı: ${liste(a.acilan, alanLabel)}`);
      return `Görev alanı değişti: ${parca.join(' · ')}`;
    }
    if (Array.isArray(a.acilan) && a.acilan.length) parca.push(`açıldı: ${liste(a.acilan, bolumAdi)}`);
    if (Array.isArray(a.kapanan) && a.kapanan.length) parca.push(`kapatıldı: ${liste(a.kapanan, bolumAdi)}`);
    if (Array.isArray(a.varsayilan) && a.varsayilan.length) parca.push(`role göre: ${liste(a.varsayilan, bolumAdi)}`);
    return `Bölüm ve izinler değişti: ${parca.join(' · ')}`;
  }
  // ayar
  if (a.ne === 'giris_guvenligi') {
    const parca: string[] = [];
    if (d.bildirim && d.bildirim[0] !== d.bildirim[1]) parca.push(`kilit bildirimi ${evetHayir(d.bildirim[1])}`);
    if (d.sms && d.sms[0] !== d.sms[1]) parca.push(`kilit SMS'i ${evetHayir(d.sms[1])}`);
    return `Giriş güvenliği: ${parca.join(', ') || 'ayar kaydedildi'}`;
  }
  const parca: string[] = [];
  const m = (d.bolum || {}) as Record<string, [unknown, unknown]>;
  for (const k of Object.keys(m)) parca.push(`${modulAdi(k)} ${evetHayir(m[k][1])}`);
  if (d.rol_yetkileri) parca.push(`rol yetkileri ${evetHayir(d.rol_yetkileri[1])}`);
  if (d.ad) parca.push(`kurum adı ${ok(ad(d.ad[0]), ad(d.ad[1]))}`);
  if (d.dosya_siniri) parca.push(`dosya sınırı ${ok(`${ad(d.dosya_siniri[0])} MB`, `${ad(d.dosya_siniri[1])} MB`)}`);
  const diger = (Array.isArray(a.diger) ? a.diger : []).map((k: string) => DIGER[k] || k);
  if (diger.length) parca.push(`${diger.join(', ')} değişti`);
  return `Kurum ayarı değişti: ${parca.join(', ') || 'kayıt güncellendi'}`;
}

/** Kaydın tek satırlık açıklaması (öğrenci adı ve kişi ayrı gösterilir) */
export function gecmisMetni(s: GecmisSatir): string {
  const a = s.ayrinti || {};
  if (s.tur === 'kullanici' || s.tur === 'rol' || s.tur === 'ayar') return yonetimMetni(s);
  if (s.tur === 'not') {
    const ne = [a.ders, a.tur].filter(Boolean).join(' · ');
    if (s.islem === 'ekle') return `Not girildi: ${ne} · ${sayi(a.puan)}`;
    if (s.islem === 'sil') return `Not silindi: ${ne} · ${sayi(a.puan)}`;
    const d = (a.degisen || {}) as Record<string, [unknown, unknown]>;
    const parca: string[] = [];
    if (d.puan) parca.push(ok(sayi(d.puan[0]), sayi(d.puan[1])));
    if (d.tavan) parca.push(`en yüksek puan ${ok(sayi(d.tavan[0]), sayi(d.tavan[1]))}`);
    if (d.ders) parca.push(`ders ${ok(ad(d.ders[0]), ad(d.ders[1]))}`);
    if (d.tur) parca.push(`tür ${ok(ad(d.tur[0]), ad(d.tur[1]))}`);
    if (d.tarih) parca.push(`tarih ${ok(kisaTarih(d.tarih[0]), kisaTarih(d.tarih[1]))}`);
    if (d.aciklama) parca.push('açıklama değişti');
    if (d.ogrenci) parca.push('başka öğrenciye aktarıldı');
    return `Not değişti: ${ne}${parca.length ? ` · ${parca.join(', ')}` : ''}`;
  }
  if (s.tur === 'yoklama') {
    const ne = [a.ders && a.ders !== 'Genel' ? a.ders : '', kisaTarih(a.tarih)].filter(Boolean).join(' · ');
    if (s.islem === 'ekle' || s.islem === 'sil') {
      const say = (a.sayilar || {}) as Record<string, number>;
      const ozet = ['present', 'absent', 'late', 'excused']
        .filter((k) => Number(say[k]) > 0)
        .map((k) => `${say[k]} ${DURUM[k].toLocaleLowerCase('tr-TR')}`)
        .join(', ');
      return s.islem === 'ekle' ? `Yoklama alındı: ${ne}${ozet ? ` · ${ozet}` : ''}` : `Yoklama silindi: ${ne}`;
    }
    if (!a.eski) return `Yoklamaya eklendi: ${durum(a.yeni)} (${ne})`;
    if (!a.yeni) return `Yoklamadan çıkarıldı: ${durum(a.eski)} idi (${ne})`;
    return `Yoklama değişti: ${ok(durum(a.eski), durum(a.yeni))} (${ne})`;
  }
  if (s.tur === 'sifre') {
    if (a.ne === 'iki_adim') return 'İki adımlı doğrulama sıfırlandı (kod uygulaması kaydı silindi)'; // Aşama 440
    if (a.ne === 'liste') return `Giriş bilgileri listesi açıldı (${sayi(a.sayi)} kişinin ilk şifresi)`;
    return a.hesap === 'teacher' ? 'Öğretmenin ilk giriş şifresi görüntülendi' : 'İlk giriş şifresi görüntülendi';
  }
  if (s.tur === 'ders_yoklama') {
    const ne = [a.ders, a.sira ? `${a.sira}. ders` : '', kisaTarih(a.tarih)].filter(Boolean).join(' · ');
    return `Ders yoklaması değişti: ${ok(durum(a.eski), durum(a.yeni))} (${ne})`;
  }
  // öğrenci bilgisi
  const no = a.numara ? ` (no ${a.numara})` : '';
  if (s.islem === 'ekle') return `Öğrenci eklendi${no}`;
  if (s.islem === 'sil') return `Öğrenci silindi${no}`;
  const d = (a.degisen || {}) as Record<string, [unknown, unknown]>;
  const parca: string[] = [];
  if (d.ad) parca.push(`ad ${ok(ad(d.ad[0]), ad(d.ad[1]))}`);
  if (d.numara) parca.push(`okul no ${ok(ad(d.numara[0]), ad(d.numara[1]))}`);
  if (d.sinif) parca.push(`sınıf ${ok(ad(d.sinif[0]), ad(d.sinif[1]))}`);
  if (d.durum) parca.push(`durum ${ok(OGRENCI_DURUM[String(d.durum[0])] || ad(d.durum[0]), OGRENCI_DURUM[String(d.durum[1])] || ad(d.durum[1]))}`);
  if (d.cinsiyet) parca.push(`cinsiyet ${ok(CINSIYET[String(d.cinsiyet[0])] || '—', CINSIYET[String(d.cinsiyet[1])] || '—')}`);
  const gizli = (Array.isArray(a.gizli) ? a.gizli : []).map((k: string) => GIZLI[k] || k);
  if (gizli.length) {
    const vs = Array.isArray(a.veli_sayisi) && a.veli_sayisi[0] !== a.veli_sayisi[1] ? ` (${a.veli_sayisi[0]} → ${a.veli_sayisi[1]} veli)` : '';
    parca.push(`${gizli.join(', ')}${(a.gizli as string[]).includes('veli') ? vs : ''} değişti`);
  }
  return `Bilgileri değişti: ${parca.join(', ') || 'kayıt güncellendi'}`;
}

// ============================================================================
// Aşama 667: işlem geçmişini Excel'e verme (yalnız Yönetim › İşlem geçmişi; aynı süzgeç). Sayfa sayfa okunur, en çok 5000 satır.
// ============================================================================
export const GECMIS_EXCEL_SINIR = 5000;

export async function gecmisTumunuOku(f: { tur?: GecmisSuzgec | null; ogrenciId?: string | null; gun: number }): Promise<{ satirlar: GecmisSatir[]; kesildi: boolean }> {
  const satirlar: GecmisSatir[] = [];
  let once: GecmisSatir | null = null;
  for (;;) {
    const parca = await islemGecmisiOku({ ...f, once });
    satirlar.push(...parca);
    if (parca.length < GECMIS_SAYFA) return { satirlar, kesildi: false };
    if (satirlar.length >= GECMIS_EXCEL_SINIR) return { satirlar: satirlar.slice(0, GECMIS_EXCEL_SINIR), kesildi: true };
    once = parca[parca.length - 1];
  }
}

const TUR_AD: Record<GecmisTur, string> = { not: 'Not', yoklama: 'Yoklama', ders_yoklama: 'Ders yoklaması', ogrenci: 'Öğrenci bilgisi', sifre: 'Şifre', kullanici: 'Öğretmen hesabı', rol: 'Yetki', ayar: 'Kurum ayarı' };

/** Excel satırları (başlık sabit sırada) */
export function gecmisExcelSatirlari(rows: GecmisSatir[]): Array<Record<string, string>> {
  return rows.map((r) => {
    const d = new Date(r.zaman);
    return {
      Tarih: isNaN(d.getTime()) ? r.zaman : d.toLocaleDateString('tr-TR'),
      Saat: isNaN(d.getTime()) ? '' : d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      Tür: TUR_AD[r.tur] || r.tur,
      İşlem: gecmisMetni(r),
      Öğrenci: r.ogrenciAd || '',
      Sınıf: r.sinifAd || '',
      'Yapan kişi': r.kimAd || '',
    };
  });
}
