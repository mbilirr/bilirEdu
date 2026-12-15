// =====================================================================================================================
// Aşama 713 (B12-01, B12-02, B10-04): SON TESLİM TEK OKUMA. Kayıtlı son teslim (homeworks.due_date, saat dilimsiz metin)
// her yerde İSTANBUL saatiyle okunur; sunucu da geç / zamanında kararını İstanbul saatine göre verir
// (trg_hs_server_submit_time). Eskiden 12 ekran cihazın saat dilimiyle okuyordu: yurt dışındaki ya da saati yanlış
// ayarlı cihazda "Süre doldu" saatlerce kayıyordu; yalnız gün yazılmış eski kayıt sabah 03:00'te bitmiş sayılıyordu.
// Kural (sunucuyla aynı): "YYYY-AA-GG" → o gün 23:59:59; "YYYY-AA-GGTSS:DD(:ss)" → İstanbul duvar saati;
// saat dilimi yazılı (Z / +03:00) → olduğu gibi. Türkiye 2016'dan beri yıl boyu UTC+3 (yaz saati yok).
// =====================================================================================================================
const IST = '+03:00';
export const ISTANBUL = 'Europe/Istanbul';

/** Kayıtlı tarih / saat metnini İstanbul saatiyle okur. Okunamazsa null. */
export function istanbulTarih(value?: string | null): Date | null {
  if (!value) return null;
  const s = String(value).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T23:59:59.999${IST}`);
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?$/.exec(s);
  if (m) {
    const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}${m[7] || ''}${IST}`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t);
}

// Aşama 717 (B12-05): saniyesiz "SS:DD" son teslim o dakikanın SONUNA kadar sürer (23:59 → 23:59:59.999); sunucu
// (odev_son_teslim_ani) aynı kuralı uygular. Yalnız karşılaştırmada kullanılır; takvim ve yazı istanbulTarih'i kullanır.
const DAKIKA_SONU = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}$/;
/** Son teslim anı: saniyesiz saat o dakikanın sonuna kadar geçerlidir. */
export function sonTeslimAni(due?: string | null): Date | null {
  const d = istanbulTarih(due);
  if (!d) return null;
  return DAKIKA_SONU.test(String(due).trim()) ? new Date(d.getTime() + 59999) : d;
}

/** Son teslim (ms). Okunamazsa NaN. */
export const sonTeslimMs = (due?: string | null): number => sonTeslimAni(due)?.getTime() ?? NaN;

/** Son teslim geçti mi (şimdiye göre) */
export const sonTeslimGecti = (due?: string | null, simdi: number = Date.now()): boolean => {
  const t = sonTeslimMs(due);
  return Number.isFinite(t) && simdi > t;
};

/** İstanbul takvim günü (YYYY-AA-GG) */
export function istanbulGunu(d: Date): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: ISTANBUL, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const g = (k: string) => p.find((x) => x.type === k)?.value || '';
  return `${g('year')}-${g('month')}-${g('day')}`;
}

/** İki an arasındaki İstanbul takvim günü farkı (b − a) */
export function gunFarki(a: Date, b: Date): number {
  const ms = (d: Date) => Date.parse(`${istanbulGunu(d)}T00:00:00Z`);
  return Math.round((ms(b) - ms(a)) / 86400000);
}

/** Son teslimi Türkçe yazar (cihazın saat diliminden bağımsız, İstanbul saati) */
export function sonTeslimYazisi(due: string | null | undefined, opts: Intl.DateTimeFormatOptions): string {
  const d = istanbulTarih(due);
  return d ? d.toLocaleString('tr-TR', { ...opts, timeZone: ISTANBUL }) : '';
}
