// ============================================================================
// Aşama 616: İLK ADIMLAR için "bu bölüm açıldı mı" bilgisi. Yalnız bu cihazda (localStorage), kişiye bağlı;
// sunucuya hiçbir şey gitmez. Ana sayfadaki ilk adımlar şeridi adımı kendiliğinden işaretlemek için okur.
// ============================================================================
const ANAHTAR = 'bilir_gezilen_v1';

function oku(): Record<string, true> {
  try {
    const v = JSON.parse(localStorage.getItem(ANAHTAR) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

/** kisi: hesap kimliği, yer: ör. 't:etuts' (öğretmen bölümü) ya da 's:homework' (öğrenci bölümü) */
export function gezildiYaz(kisi: string | undefined | null, yer: string): void {
  if (!kisi) return;
  const k = `${kisi}|${yer}`;
  const v = oku();
  if (v[k]) return;
  v[k] = true;
  try {
    localStorage.setItem(ANAHTAR, JSON.stringify(v));
  } catch {
    /* depolama kapalıysa adım yalnız verilerle işaretlenir */
  }
}

export const gezildiMi = (kisi: string | undefined | null, yer: string): boolean => !!kisi && !!oku()[`${kisi}|${yer}`];

// Aşama 617: öğrenci alt menüsünün 4. yeri için bölüm açılma sayısı (yalnız bu cihazda)
const SAYAC = 'bilir_bolum_sayac_v1';
function sayacOku(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(SAYAC) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
export function sayacArttir(kisi: string | undefined | null, yer: string): void {
  if (!kisi) return;
  const v = sayacOku();
  const k = `${kisi}|${yer}`;
  v[k] = Math.min(9999, (v[k] || 0) + 1);
  try {
    localStorage.setItem(SAYAC, JSON.stringify(v));
  } catch {
    /* sayılmazsa varsayılan düzen kalır */
  }
}
/** adaylar arasında en çok açılan; varsayılanı ancak açıkça (en az 3 fazla) geçen aday değiştirir (menü zıplamasın) */
export function enCokAcilan(kisi: string | undefined | null, adaylar: string[], varsayilan: string): string {
  if (!kisi) return varsayilan;
  const v = sayacOku();
  const n = (y: string) => v[`${kisi}|${y}`] || 0;
  let en = varsayilan;
  for (const a of adaylar) if (n(a) >= n(en) + 3) en = a;
  return en;
}

