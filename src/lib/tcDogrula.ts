// ============================================================================
// Aşama 632: TC kimlik numarası biçim denetimi (saf işlev; ağ/Supabase bağımlılığı yok).
// tcApi.ts'ten ayrıldı: optik eşleştirme (eslestir.ts) testte de Supabase yüklemeden çalışsın.
// ============================================================================

/** Resmî TC kimlik numarası denetimi (11 hane, kontrol haneleri). Geçerliyse rakamları, değilse '' döner. */
export function validTc(v: unknown): string {
  const s = String(v ?? '').replace(/\D/g, '');
  if (!/^[1-9]\d{10}$/.test(s)) return '';
  const d = s.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if (((((odd * 7 - even) % 10) + 10) % 10) !== d[9]) return '';
  if (d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 !== d[10]) return '';
  return s;
}
