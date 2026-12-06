// ============================================================================
// Aşama 560: Yönetim › Kurumlar › kurum › "Belge yükleme boyutu" (yalnız sistem sahibi).
//  10 / 25 / 50 / 100 MB; seçim anında kaydedilir. Kurumdaki herkes (öğretmen, idare, öğrenci) belge arşivine,
//  ödev kaynağına ve ödev teslimine en fazla bu boyutta dosya yükler. Sunucu depo kutusuyla zorlar.
// ============================================================================
import React, { useState } from 'react';
import { HardDriveUpload } from 'lucide-react';
import { Segmented, cx } from '../ui/kit';
import { bildir } from '../../lib/bildirim';
import { DOSYA_SINIR_SECENEKLERI, VARSAYILAN_DOSYA_SINIRI, type DosyaSiniriMb } from '../../lib/fileStorage';
import { kurumDosyaSiniriAyarla } from '../../lib/dosyaSiniri';

const SECENEKLER = DOSYA_SINIR_SECENEKLERI.map((mb) => ({ value: String(mb), label: `${mb} MB` }));

export const BelgeBoyutuIzni: React.FC<{
  kurumId: string;
  kurumAdi: string;
  /** null = 560 SQL'i henüz yok */
  deger: DosyaSiniriMb | null;
  onKaydedildi: (mb: DosyaSiniriMb) => void;
}> = ({ kurumId, kurumAdi, deger, onKaydedildi }) => {
  const [busy, setBusy] = useState(false);
  const sqlYok = deger === null;
  const mb = deger ?? VARSAYILAN_DOSYA_SINIRI;

  const sec = async (v: string) => {
    const yeni = Number(v) as DosyaSiniriMb;
    if (busy || sqlYok || yeni === mb) return;
    setBusy(true);
    try {
      const kayit = await kurumDosyaSiniriAyarla(kurumId, yeni);
      onKaydedildi(kayit);
      bildir({ tur: 'basari', baslik: `${kurumAdi}: belge boyutu ${kayit} MB` });
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Belge boyutu kaydedilemedi', ayrinti: e?.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5" id={`kurum-dosya-siniri-${kurumId}`}>
      <span className="w-8 h-8 rounded-lg bg-surface-2 text-muted grid place-items-center shrink-0">
        <HardDriveUpload className="w-4 h-4" aria-hidden />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-fg">Belge yükleme boyutu: {mb} MB</p>
        <p className="text-xs text-muted">
          {sqlYok ? '560 numaralı SQL çalıştırılınca açılır.' : `Belge, ödev kaynağı ve öğrenci teslimi: dosya başına en fazla ${mb} MB.`}
        </p>
      </div>
      <div
        className={cx('shrink-0 transition-opacity', (busy || sqlYok) && 'pointer-events-none opacity-60')}
        aria-busy={busy}
        aria-disabled={sqlYok}
        aria-label="Belge yükleme boyutu"
        data-testid="kurum-dosya-siniri"
      >
        <Segmented size="sm" items={SECENEKLER} value={String(mb)} onChange={(v) => void sec(v)} />
      </div>
    </div>
  );
};

export default BelgeBoyutuIzni;
