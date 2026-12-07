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
