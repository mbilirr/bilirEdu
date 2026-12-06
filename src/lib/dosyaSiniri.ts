import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { dosyaSiniriniOku, VARSAYILAN_DOSYA_SINIRI, DOSYA_SINIR_SECENEKLERI, type DosyaSiniriMb } from './fileStorage';

// ============================================================================
// Aşama 560: BELGE YÜKLEME BOYUTU İZNİ (kurumlar.dosya_siniri_mb; yalnız sistem sahibi değiştirir)
//  - useDosyaSiniri(): yükleme ekranlarında "en fazla N MB" yazısı ve ön denetim. Ekran her açıldığında
//    sunucudan bir kez okunur (tam senkron); son değer bellekte tutulur, yazı titremez
//    (hesap değişiminde sayfa yeniden yüklendiği için başka hesabın değeri kalmaz).
//  - Asıl zorlama sunucuda: depo kutusu sınırı + zz560 kuralı (fileStorage.uploadFile ayrıca taze okur).
// ============================================================================

let sonDeger: DosyaSiniriMb = VARSAYILAN_DOSYA_SINIRI;

/** Oturumdaki kişinin yükleme sınırı (MB). acik=false iken sorgu atılmaz (eski yöntem/kapalı pencere). */
export function useDosyaSiniri(acik = true): DosyaSiniriMb {
  const [mb, setMb] = useState<DosyaSiniriMb>(sonDeger);
  useEffect(() => {
    if (!acik) return;
    let alive = true;
    void dosyaSiniriniOku().then((v) => {
      sonDeger = v;
      if (alive) setMb(v);
    });
    return () => {
      alive = false;
    };
  }, [acik]);
  return mb;
}

// --- Sistem sahibi: Yönetim › Kurumlar ---

const sqlYok = (e: { code?: string; message?: string } | null) =>
  !!e && /PGRST202|42883|schema cache|kurum_dosya_sinir/i.test(`${e.code || ''} ${e.message || ''}`);

/** Bütün kurumların sınırı; 560 SQL'i yoksa null */
export async function kurumDosyaSinirlari(): Promise<Record<string, DosyaSiniriMb> | null> {
  const { data, error } = await supabase.rpc('kurum_dosya_sinirlari');
  if (error) return null;
  const out: Record<string, DosyaSiniriMb> = {};
  for (const r of (data || []) as Array<{ kurum_id: string; mb: number }>) {
    out[String(r.kurum_id)] = (DOSYA_SINIR_SECENEKLERI as readonly number[]).includes(Number(r.mb))
      ? (Number(r.mb) as DosyaSiniriMb)
      : VARSAYILAN_DOSYA_SINIRI;
  }
  return out;
}

export async function kurumDosyaSiniriAyarla(kurumId: string, mb: DosyaSiniriMb): Promise<DosyaSiniriMb> {
  const { data, error } = await supabase.rpc('kurum_dosya_siniri_ayarla', { p_kurum_id: kurumId, p_mb: mb });
  if (error) {
    if (sqlYok(error)) throw new Error('Belge boyutu izni için 560 numaralı SQL dosyasını Supabase\'de çalıştırın.');
    throw new Error(error.message || 'Kaydedilemedi.');
  }
  return Number(data) as DosyaSiniriMb;
}
