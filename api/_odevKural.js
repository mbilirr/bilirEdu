// =====================================================================================================================
// Aşama 709: ÖDEV TEK DURUM SÖZLÜĞÜ — sunucu kopyası. İstemcideki karşılığı src/lib/odevDurum.ts (kayitliSonuc,
// gecTeslimMi, sonucYazisi) ve src/lib/odevTeslimZamani.ts (ogrenciTeslimEtti); kural değişirse ikisi birlikte.
// Kural: öğretmen işaretlediyse o; işaret yoksa öğrencinin GERÇEK teslimi "Yaptı" sayılır. Öğretmenin işaretiyle açılan
// satır ve boş teslim teslim sayılmaz. Geç yapılan ödev veliye "GEÇ YAPILDI" olarak yazılır.
// =====================================================================================================================
export const ODEV_DURUMLAR = ['yapti', 'yapmadi', 'eksik', 'getirmedi', 'gelmedi', 'izinli'];
export const ODEV_DURUM_SMS = { yapti: 'YAPILDI', yapmadi: 'YAPILMADI', eksik: 'EKSİK YAPILDI', getirmedi: 'GETİRİLMEDİ', gelmedi: 'ÖĞRENCİ DERSTE YOKTU', izinli: 'İZİNLİ' };
const OGRETMEN_NOTLARI = new Set(['Ödev tamamlandı', 'Eksik ödev', 'Ödev yapılmadı', 'İzinli', 'Ödev getirilmedi', 'Derse gelmedi']);

/** Öğrenci sistemden gerçekten teslim etti mi? sql/708 kuruluysa ogrenci_teslim_at'e, değilse içeriğe bakılır. */
export function ogrenciTeslimEtti(sub) {
  if (!sub) return false;
  if (Object.prototype.hasOwnProperty.call(sub, 'ogrenci_teslim_at')) return !!sub.ogrenci_teslim_at;
  if (sub.status !== 'on_time' && sub.status !== 'late') return false;
  const not = String(sub.notes || '').trim();
  const kaynak = Array.isArray(sub.resources) && sub.resources.length > 0;
  return kaynak || String(sub.attachment_link || '').trim() !== '' || (not !== '' && !OGRETMEN_NOTLARI.has(not));
}

/** Kayıtlı sonuç (Ödev kontrolüyle aynı) */
export function odevSonucu(sub) {
  if (!sub) return '';
  if (sub.check_status && ODEV_DURUMLAR.includes(sub.check_status)) return sub.check_status;
  return ogrenciTeslimEtti(sub) ? 'yapti' : '';
}

/** Öğrencinin kendi teslimi son tarihten sonra mı geldi */
export const gecTeslimMi = (sub) => !!sub && sub.status === 'late' && ogrenciTeslimEtti(sub);

/** SMS / e-postada yazan sonuç (B4-03: geç yapılan ayrıca) */
export const odevSonucYazisi = (durum, gec) => (gec && durum === 'yapti' ? 'GEÇ YAPILDI' : ODEV_DURUM_SMS[durum]);

/** "Henüz teslim etmedin" hatırlatması gitmeli mi (B14-01): gerçek teslim, "Yaptı" ve "İzinli" almaz */
export function hatirlatmaGerekir(sub) {
  if (!sub) return true;
  if (sub.check_status === 'yapti' || sub.check_status === 'izinli') return false;
  return !ogrenciTeslimEtti(sub);
}

/**
 * Aşama 710: ödevin dondurulmuş öğrenci listesi (sql/710, homeworks.hedef_ogrenciler). Varsa öğrenciler YALNIZ bu
 * listedir (sonradan sınıfa gelen eski ödevi almaz; sınıf değiştiren eski ödevinde kalır). Sütun yoksa null: eski kural.
 * İstemcideki karşılığı src/services/satirDonusumleri.ts odevHedefIdleri.
 */
export function odevHedefListesi(hw) {
  return hw && Array.isArray(hw.hedef_ogrenciler) ? hw.hedef_ogrenciler.filter(Boolean).map(String) : null;
}
