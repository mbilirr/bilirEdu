import React, { useState } from 'react';
import { CheckCircle2, Eraser, Loader2, Search } from 'lucide-react';
import { InfoTip } from '../ui/Compact';
import { ConfirmDeleteModal } from '../Common/ConfirmDeleteModal';
import { eskiKayitlariSay, eskiKayitlariTemizle, type EskiKayitSonucu } from '../../lib/eskiKayitTemizligi';

// ============================================================================
// Aşama 672: Eski kayıt temizliği (yalnız sistem sahibi; Yönetim › Yedek ve bakım)
// Her gece kendiliğinden çalışır. Burada önce "kaç kayıt silinecek" sayılır, onayla hemen aynı kural çalışır.
// Not, yoklama, öğrenci bilgisi gibi asıl verilere dokunmaz; yalnız gönderim ve iz kayıtları.
// ============================================================================

const sayi = (n: number) => n.toLocaleString('tr-TR');

export const EskiKayitTemizligi: React.FC = () => {
  const [ozet, setOzet] = useState<EskiKayitSonucu | null>(null);
  const [sonuc, setSonuc] = useState<EskiKayitSonucu | null>(null);
  const [mesgul, setMesgul] = useState<'say' | 'sil' | null>(null);
  const [onay, setOnay] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const say = async () => {
    setMesgul('say');
    setHata(null);
    setSonuc(null);
    try {
      setOzet(await eskiKayitlariSay());
    } catch (e: any) {
      setHata(e?.message || 'Sayılamadı.');
    } finally {
      setMesgul(null);
    }
  };

  const sil = async () => {
    setOnay(false);
    setMesgul('sil');
    setHata(null);
    try {
      const r = await eskiKayitlariTemizle();
      setSonuc(r);
      setOzet(await eskiKayitlariSay());
    } catch (e: any) {
      setHata(e?.message || 'Temizlenemedi.');
    } finally {
      setMesgul(null);
    }
  };

  return (
    <section id="eski-kayit-temizligi" className="bg-surface border border-line rounded-2xl p-5 shadow-lg space-y-3">
      <div className="flex items-center gap-2.5">
        <div className="w-10 h-10 rounded-xl bg-brand/15 border border-brand/30 text-brand-fg flex items-center justify-center shrink-0">
          <Eraser className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-fg">Eski Kayıt Temizliği</h2>
          <p className="text-xs text-muted">Gönderim ve iz kayıtları · her gece kendiliğinden</p>
        </div>
      </div>
      <p className="text-xs text-muted flex items-center gap-1">
        Not, yoklama ve öğrenci bilgisine dokunmaz.
        <InfoTip text="E-posta, SMS ve bildirim gönderim kayıtları 1 yıl; işlem geçmişi, gözüyle bak, rol ve yoklama değişiklik geçmişi 2 yıl saklanır. Süresi dolanlar her gece silinir. Buradan beklemeden temizleyebilirsiniz: önce kaç kayıt silineceği gösterilir. Silinen kayıt geri gelmez." />
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={say} disabled={!!mesgul} className="ui-btn ui-btn-secondary">
          {mesgul === 'say' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          Silinecekleri Say
        </button>
        {ozet && ozet.toplam > 0 && (
          <button type="button" onClick={() => setOnay(true)} disabled={!!mesgul} className="ui-btn ui-btn-danger">
            {mesgul === 'sil' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eraser className="w-4 h-4" />}
            {sayi(ozet.toplam)} Kaydı Şimdi Temizle
          </button>
        )}
      </div>
      {ozet && (
        <div role="status" className="text-xs text-fg-2 bg-canvas/60 border border-line rounded-xl p-3 space-y-1">
          {ozet.toplam === 0 ? (
            <p className="text-success-fg flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Süresi dolmuş kayıt yok.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {ozet.satirlar
                .filter((s) => s.sayi > 0)
                .map((s) => (
                  <li key={s.tablo} className="flex justify-between gap-3">
                    <span>{s.ad}</span>
                    <strong className="tabular-nums">{sayi(s.sayi)}</strong>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
      {sonuc && (
        <p role="status" className="text-xs text-success-fg">
          {sayi(sonuc.toplam)} eski kayıt silindi.{ozet && ozet.toplam > 0 ? ' Kalanlar bu gece silinir (tek seferde tablo başına 20.000).' : ''}
        </p>
      )}
      {hata && (
        <div role="alert" className="p-3 rounded-xl text-xs border bg-danger-soft border-danger/30 text-danger-fg">
          {hata}
        </div>
      )}
      <ConfirmDeleteModal
        isOpen={onay}
        onClose={() => setOnay(false)}
        onConfirm={sil}
        title="Eski kayıtlar silinsin mi?"
        description="Süresi dolmuş gönderim ve iz kayıtları kalıcı olarak silinir. Not, yoklama ve öğrenci bilgisi etkilenmez."
        itemBadge={ozet ? `${sayi(ozet.toplam)} kayıt` : undefined}
        confirmButtonText="Evet, Temizle"
      />
    </section>
  );
};
