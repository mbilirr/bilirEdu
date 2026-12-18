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

// Aşama 779 (Mustafa, 18 Ara: "bütün derslerin renkleri birbirinden farklı olsun"): bir haftalık planda iki ders aynı
// renkte görünmez. Eskiden 'Her Ders' adına göre pembeye (Türkçe) düşüyordu; lise dersleri (Fizik/Kimya/Biyoloji,
// Tarih/Coğrafya/Felsefe) aynı rengi paylaşıyordu. Ortaokul LGS derslerinin rengi DEĞİŞMEDİ. Sosyal Bilgiler ile İnkılap
// aynı kalır (aynı sınıfta birlikte okutulmaz, 637 kararı). Renk her ekranda bu dosyadan gelir (Soru Takibi dahil).
const EK = {
  arduvaz: 'var(--seri-1)',
  gul: 'var(--seri-2)',
  limon: 'var(--seri-8)',
  turuncu: 'var(--seri-9)',
  camYesili: 'var(--seri-11)',
  tas: 'var(--seri-12)',
} as const;

// ders adının içinde geçen anahtar → renk (sıra önemli: ilk eşleşen)
const SABIT: Array<[RegExp, string]> = [
  [/^her ders$/, EK.turuncu], // Aşama 779
  [/\bmatematik\b/, DERS_RENKLERI[0]],
  [/\bgeometri\b/, EK.arduvaz], // Aşama 779
  [/\bkimya\b/, EK.gul], // Aşama 779
  [/\bbiyoloji\b/, EK.limon], // Aşama 779
  [/\bfen\b|\bfizik\b/, DERS_RENKLERI[1]],
  [/\bdin\b|\bdegerler\b|\bahlak\b/, DERS_RENKLERI[2]],
  [/\bcografya\b/, EK.camYesili], // Aşama 779
  [/\bfelsefe\b|\bpsikoloji\b|\bsosyoloji\b|\bmantik\b/, EK.tas], // Aşama 779
  [/\binkilap\b|\bsosyal\b|\btarih\b/, DERS_RENKLERI[3]],
  [/\bturkce\b|\bedebiyat|\bparagraf\b/, DERS_RENKLERI[4]],
  [/\bingilizce\b|\balmanca\b|\barapca\b|\bfransizca\b|\byabanci\b/, DERS_RENKLERI[5]],
];
// Listede olmayan ders (Görsel Sanatlar, Müzik…): ana derslerin renginden AYRI 5 renkten biri (her zaman aynısı)
const BILINMEYEN = [EK.arduvaz, EK.gul, EK.limon, EK.camYesili, EK.tas] as const;

/** Dersin renk sırası: ana ders 0–5 (DERS_RENKLERI), ek renkli ders 6+; 'Diğer' / boş için -1 */
export function dersRenkSirasi(ders: string | null | undefined): number {
  const r = dersRenkHam(ders);
  if (!r) return -1;
  const i = (DERS_RENKLERI as readonly string[]).indexOf(r);
  return i >= 0 ? i : DERS_RENKLERI.length + Object.values(EK).indexOf(r as (typeof EK)[keyof typeof EK]);
}

function dersRenkHam(ders: string | null | undefined): string | null {
  const k = katla(String(ders || ''));
  if (!k || k === 'diger') return null;
  for (const [re, renk] of SABIT) if (re.test(k)) return renk;
  let h = 0;
  for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return BILINMEYEN[h % BILINMEYEN.length];
}

/** Dersin rengi (CSS değeri) */
export function dersRenk(ders: string | null | undefined): string {
  return dersRenkHam(ders) || DIGER_RENK;
}

/** `.ders-renk` sınıfıyla birlikte verilir: etiket/çip/çubuk rengini --ders değişkeninden alır (index.css) */
export function dersStil(ders: string | null | undefined): React.CSSProperties {
  return { ['--ders' as string]: dersRenk(ders) } as React.CSSProperties;
}

/** Ders dışı bir öğeye (kart simgesi vb.) 7 renkten birini verir: sıra 0–5 (DERS_RENKLERI) */
export function renkStil(sira: number): React.CSSProperties {
  return { ['--ders' as string]: DERS_RENKLERI[((sira % DERS_RENKLERI.length) + DERS_RENKLERI.length) % DERS_RENKLERI.length] } as React.CSSProperties;
}
