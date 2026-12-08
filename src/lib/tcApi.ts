// ============================================================================
// TC KİMLİK PARMAK İZİ (Aşama 50) — /api/tc istemcisi
// TC numarası tarayıcıda yalnızca geçici olarak bellekte durur; sunucu geri çevrilemez parmak izi döndürür.
// TC hiçbir yere kaydedilmez, ekranda gösterilmez, yapay zekâya gönderilmez.
// ============================================================================
import { supabase } from './supabase';

// Aşama 632: biçim denetimi saf dosyaya taşındı (tcDogrula.ts); eski içe aktarmalar bozulmasın diye buradan da verilir.
import { validTc } from './tcDogrula';
export { validTc };

/** TC'lerin parmak izleri (aynı sırayla; geçersiz olanlar null). 1000'lik parçalar halinde. */
export async function hashTcs(tcs: string[]): Promise<{ ok: true; hashes: Array<string | null> } | { ok: false; error: string }> {
  let token: string | null = null;
  try {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token || null;
  } catch {
    token = null;
  }
  if (!token) return { ok: false, error: 'Oturum bulunamadı. Lütfen yeniden giriş yapın.' };
  const out: Array<string | null> = [];
  for (let i = 0; i < tcs.length; i += 1000) {
    const part = tcs.slice(i, i + 1000).map((t) => validTc(t));
    let res: Response;
    try {
      res = await fetch('/api/tc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tcs: part }),
      });
    } catch {
      return { ok: false, error: 'TC servisine ulaşılamadı (internet bağlantısını kontrol edin).' };
    }
    let data: any = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok || !data || !data.ok || !Array.isArray(data.hashes)) {
      if (res.status === 404) return { ok: false, error: 'TC servisi bulunamadı (api/tc.js yüklenmemiş).' };
      return { ok: false, error: (data && data.error) || `TC servisi hata verdi (${res.status}).` };
    }
    out.push(...data.hashes.map((h: unknown) => (typeof h === 'string' && h ? h : null)));
  }
  return { ok: true, hashes: out };
}
