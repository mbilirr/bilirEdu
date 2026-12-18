// ============================================================================
// Aşama 765: KURTARMA PIN'İ KURALI — veritabanındaki zz765_pin_sorunu (sql/765) ile AYNI kural.
// 6 rakam; aynı rakam (111111), sıralı (123456, 987654, 890123) ve tekrarlanan desen (121212, 123123) olmaz.
// ============================================================================

export const PIN_UZUNLUK = 6;

/** PIN uygun değilse kısa açıklama, uygunsa null. */
export function pinSorunu(pin: string): string | null {
  const v = String(pin ?? '');
  if (!/^[0-9]{6}$/.test(v)) return 'PIN 6 rakam olmalı.';
  if (/^(.)\1{5}$/.test(v)) return 'Aynı rakamı tekrarlama (ör. 111111).';
  const d = v.split('').map(Number);
  let artan = true;
  let azalan = true;
  for (let i = 1; i < 6; i++) {
    if ((d[i] - d[i - 1] + 10) % 10 !== 1) artan = false;
    if ((d[i - 1] - d[i] + 10) % 10 !== 1) azalan = false;
  }
  if (artan || azalan) return 'Sıralı rakam kullanma (ör. 123456).';
  if (v.slice(0, 2) === v.slice(2, 4) && v.slice(2, 4) === v.slice(4, 6)) return 'Tekrarlanan desen kullanma (ör. 121212).';
  if (v.slice(0, 3) === v.slice(3, 6)) return 'Tekrarlanan desen kullanma (ör. 123123).';
  return null;
}

/** Yazılan değerden yalnız rakamları alır (en çok 6). Telefonda sayı klavyesiyle de yapıştırmada da aynı. */
export const pinTemizle = (v: string): string => String(v ?? '').replace(/\D/g, '').slice(0, PIN_UZUNLUK);

/** Resmî TC kuralı (11 hane, ilk hane 0 değil, iki kontrol hanesi) — sunucu da aynısını denetler */
export function tcKuralaUygun(v: string): boolean {
  const s = String(v || '');
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const d = s.split('').map(Number);
  const tek = d[0] + d[2] + d[4] + d[6] + d[8];
  const cift = d[1] + d[3] + d[5] + d[7];
  if ((((tek * 7 - cift) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}
