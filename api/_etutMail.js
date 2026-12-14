// ============================================================================
// Aşama 468: ETÜT E-POSTALARININ KONU SATIRI VE ÖNİZLEMESİ (saf işlevler; api/mail.js kullanır, tests/etutMail.test.ts dener).
// Adı "_" ile başladığı için Vercel bunu ayrı bir adres olarak yayınlamaz; yalnızca içe aktarılır.
// Amaç: gelen kutusunda ilk ~30 karakter görünür; ayırt eden bilgi (ders saati, saat, ders, sınıf) başta olsun,
// yıl ve gün adı yazılmasın. "4. ders" kurumun Ders saatleri ayarından (kurum_ders_ayar.saatler) bulunur.
// ============================================================================
const AY_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

const dakika = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Etüt saati hangi ders saatinin içinde kalıyor (bas ≤ saat < bit)? 1'den başlar; denk gelmezse 0. */
export function dersNo(saatler, saat) {
  const t = dakika(saat);
  if (t === null || !Array.isArray(saatler)) return 0;
  for (let i = 0; i < saatler.length; i++) {
    const b = dakika(saatler[i] && saatler[i].bas);
    const e = dakika(saatler[i] && saatler[i].bit);
    if (b !== null && e !== null && t >= b && t < e) return i + 1;
  }
  return 0;
}

/** "4. ders (10:20)"; ders saatine denk gelmiyorsa yalnız "10:20"; saat yoksa boş */
export function zamanYazisi(saat, saatler) {
  const s = clean(saat);
  if (!s) return '';
  const n = dersNo(saatler, s);
  return n ? `${n}. ders (${s})` : s;
}

/** "3 Ara" (etüt bugün değilse konu satırına yazılır; bugünse boş) */
export function gunKisa(tarih, bugun) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(tarih || ''));
  if (!m || String(tarih).slice(0, 10) === String(bugun || '').slice(0, 10)) return '';
  return `${Number(m[3])} ${AY_KISA[Number(m[2]) - 1]}`;
}

/** Öğrencilerin sınıfları: "8/A" · "8/A, 8/B" · "8/A, 8/B +1" */
export function sinifOzeti(ogrenciler) {
  const set = [];
  for (const s of Array.isArray(ogrenciler) ? ogrenciler : []) {
    const c = clean(s && (s.class_name || s.sinif));
    if (c && !set.includes(c)) set.push(c);
  }
  if (set.length <= 2) return set.join(', ');
  return `${set.slice(0, 2).join(', ')} +${set.length - 2}`;
}

/** "İrem Girgin" → "İrem G." */
export function kisaAd(ad) {
  const p = clean(ad).split(' ').filter(Boolean);
  if (p.length < 2) return p[0] || '';
  return `${p.slice(0, -1).join(' ')} ${p[p.length - 1][0].toLocaleUpperCase('tr')}.`;
}

/**
 * Etüt e-postasının konu satırı: "<ön ek> [3 Ara] 4. ders (10:20) · Fen Bilimleri · 8/A"
 * onEk: "Etüt", "Etüt atandı", "Etüt iptal" … ; en çok 120 karakter.
 */
export function etutKonuBasligi({ onEk, tarih, saat, saatler, bugun, ders, sinif }) {
  const parcalar = [clean(onEk) || 'Etüt'];
  const gun = gunKisa(tarih, bugun);
  if (gun) parcalar.push(gun);
  const z = zamanYazisi(saat, saatler);
  const bas = parcalar.join(' ') + (z ? ` ${z}` : '');
  const son = [bas, clean(ders), clean(sinif)].filter(Boolean).join(' · ');
  return son.slice(0, 120);
}

/** Gmail'in konu satırının yanında gösterdiği özet (mailin en üstündeki görünmeyen metin); en çok 140 karakter */
export function etutOnizleme({ konu, ogretmen, ogrenciSayisi, yer, ek }) {
  const p = [];
  if (clean(ek)) p.push(clean(ek));
  if (clean(konu)) p.push(clean(konu));
  if (clean(ogretmen)) p.push(`Etüt öğretmeni: ${clean(ogretmen)}`);
  if (Number(ogrenciSayisi) > 0) p.push(`${Number(ogrenciSayisi)} öğrenci`);
  else if (clean(yer)) p.push(clean(yer));
  return p.join(' · ').slice(0, 140);
}

/** Etüde yazılmamış öğrenciler e-postasında saatler: "3. ders (09:30)" · "09:30, 10:20 +1" */
export function saatOzeti(saatlerListesi, saatler) {
  const tekil = [];
  for (const s of Array.isArray(saatlerListesi) ? saatlerListesi : []) {
    const z = zamanYazisi(s, saatler);
    if (z && !tekil.includes(z)) tekil.push(z);
  }
  if (tekil.length <= 2) return tekil.join(', ');
  return `${tekil.slice(0, 2).join(', ')} +${tekil.length - 2}`;
}

// Aşama 693: "kaydedince hemen gitsin" etütlerinde e-postayı kaydeden kişinin tarayıcısı başlatır. İstek sunucuya
// hiç ulaşmazsa (sekme kapandı, bağlantı koptu) e-posta hiç gitmiyordu. 10 dakikalık zamanlayıcı bu etütleri bulur.
export const TELAFI_BEKLE_DK = 3; // tarayıcının kendi gönderimine pay
export const TELAFI_PENCERE_DK = 120; // yalnız son 2 saatte kaydedilenler (eski etütlere toplu e-posta gitmez)

/**
 * Etüt telafi gönderimine aday mı? Yalnız: kaydederken "e-posta gönder" seçilmiş (anindaMail), zamanlı/kapalı değil,
 * 3 dk – 2 saat önce kaydedilmiş, bitmemiş ve bu etüt için hiç "yeni etüt" e-posta kaydı yok (tarayıcı ulaşamamış).
 * @param {{ id: string, anindaMail?: boolean, mailMode?: string, createdAt?: string, time?: string, duration?: number }} etut
 * @param {{ nowMs: number, nowMinutes: number, kayitliIdler: Set<string> }} ctx
 */
export function anindaTelafiAdayi(etut, { nowMs, nowMinutes, kayitliIdler }) {
  if (!etut || etut.anindaMail !== true || etut.mailMode) return false;
  if (kayitliIdler && kayitliIdler.has(String(etut.id))) return false;
  const t = Date.parse(String(etut.createdAt || ''));
  if (Number.isNaN(t)) return false;
  const gecen = (nowMs - t) / 60000;
  if (gecen < TELAFI_BEKLE_DK || gecen > TELAFI_PENCERE_DK) return false;
  const st = dakika(etut.time);
  if (st !== null && nowMinutes > st + (Number(etut.duration) || 45)) return false; // bitmiş etüde gitmez
  return true;
}
