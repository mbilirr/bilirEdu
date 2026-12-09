import type React from 'react';
// ============================================================================
// Aşama 637: DERS RENGİ — TEK KAYNAK. Soru Takibi'nin daire grafiğindeki 7 canlı renk (index.css --seri-*, açık/koyu
// çifti hazır) derse SABİT bağlanır: aynı ders her ekranda aynı renktir (daire grafiği, ders çubukları, haftalık plan
// görev kartları, Zümreler). Eskiden daire grafiği rengi sıraya göre, plan etiketi adın harflerinden (8 ham Tailwind
// rengi) seçiliyordu; aynı ders iki ekranda iki renk oluyordu.
// Aşama 638b KURAL (Mustafa, 9 Ara): mavi-mor YOK. Ders renkleri Mustafa'nın 7 renginden; mor çok az (yalnız yabancı dil).
// Matematik lacivert (sitenin vurgusu), Fen camgöbeği, Din yeşil, Sosyal/İnkılap kehribar, Türkçe pembe, yabancı dil mor.
// Listede olmayan ders adına göre mor DIŞINDAKİ 5 renkten birine düşer (her zaman aynısı); 'Diğer' gri.
// ============================================================================

/** 7 renk: 6 ders rengi + Diğer (gri). Değerler CSS değişkenidir; koyu temada kendiliğinden açık ton olur. */
export const DERS_RENKLERI = [
  'var(--color-brand)', // lacivert (Aşama 638b: indigo yerine)
  'var(--seri-6)', // camgöbeği
  'var(--seri-3)', // yeşil
  'var(--seri-4)', // kehribar
  'var(--seri-7)', // pembe
  'var(--seri-5)', // mor
] as const;
export const DIGER_RENK = 'var(--color-line-strong)';

const katla = (s: string) =>
  s
    .toLocaleLowerCase('tr')
    .replace(/[ışğüöçâîû]/g, (c) => ({ ı: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' })[c] || c)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// ders adının içinde geçen anahtar → renk sırası
const SABIT: Array<[RegExp, number]> = [
  [/\bmatematik\b|\bgeometri\b/, 0],
  [/\bfen\b|\bfizik\b|\bkimya\b|\bbiyoloji\b/, 1],
  [/\bdin\b|\bdegerler\b|\bahlak\b/, 2],
  [/\binkilap\b|\bsosyal\b|\btarih\b|\bcografya\b|\bfelsefe\b/, 3],
  [/\bturkce\b|\bedebiyat\b|\bparagraf\b/, 4],
  [/\bingilizce\b|\balmanca\b|\barapca\b|\bfransizca\b|\byabanci\b/, 5],
];

/** Dersin renk sırası (0–5); 'Diğer' / boş için -1 */
export function dersRenkSirasi(ders: string | null | undefined): number {
  const k = katla(String(ders || ''));
  if (!k || k === 'diger') return -1;
  for (const [re, i] of SABIT) if (re.test(k)) return i;
  let h = 0;
  for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % (DERS_RENKLERI.length - 1); // Aşama 638b: bilinmeyen ders mora düşmez (mor çok az kullanılır)
}

/** Dersin rengi (CSS değeri) */
export function dersRenk(ders: string | null | undefined): string {
  const i = dersRenkSirasi(ders);
  return i < 0 ? DIGER_RENK : DERS_RENKLERI[i];
}

/** `.ders-renk` sınıfıyla birlikte verilir: etiket/çip/çubuk rengini --ders değişkeninden alır (index.css) */
export function dersStil(ders: string | null | undefined): React.CSSProperties {
  return { ['--ders' as string]: dersRenk(ders) } as React.CSSProperties;
}

/** Ders dışı bir öğeye (kart simgesi vb.) 7 renkten birini verir: sıra 0–5 (DERS_RENKLERI) */
export function renkStil(sira: number): React.CSSProperties {
  return { ['--ders' as string]: DERS_RENKLERI[((sira % DERS_RENKLERI.length) + DERS_RENKLERI.length) % DERS_RENKLERI.length] } as React.CSSProperties;
}
