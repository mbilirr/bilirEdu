import React, { useEffect, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { Panel } from '../ui/kit';
import { appConfirm, appCopyFallback } from '../../lib/appDialog';
import { basariBildir, hataBildir } from '../../lib/bildirim';
import { TakvimDurumu, takvimBaglantisi, takvimDurumu, takvimKapat } from '../../services/dersService';

// ============================================================================
// Aşama 656: TAKVİME EKLE (yalnız öğretmen) — telefon takvimi gizli bağlantıya abone olur, dersleri kendisi çeker
// (geçen haftadan 8 hafta ilerisine; tatil yok, vekil girilen ders var). Bağlantıda öğrenci adı yok.
// Yenile: eski bağlantı çalışmaz olur (ör. bağlantı başkasına gittiyse). Kapat: takvim bir sonraki yenilemede boşalır.
// ============================================================================

const BTN = 'ui-btn ui-btn-sm h-8';

export const TakvimAboneligi: React.FC = () => {
  const [durum, setDurum] = useState<TakvimDurumu | null | undefined>(undefined); // null = SQL 656 yok
  const [adres, setAdres] = useState('');
  const [mesgul, setMesgul] = useState(false);

  useEffect(() => {
    let iptal = false;
    takvimDurumu()
      .then((d) => !iptal && setDurum(d))
      .catch(() => !iptal && setDurum(null));
    return () => {
      iptal = true;
    };
  }, []);

  if (durum === undefined || durum === null) return null; // kurulu değilse görünmez

  const kopyala = async (a: string) => {
    try {
      await navigator.clipboard.writeText(a);
      basariBildir('Takvim bağlantısı kopyalandı.', 'Telefon takviminde "Abonelik ekle" bölümüne yapıştırın.');
    } catch {
      await appCopyFallback('Takvim bağlantısı', a);
    }
  };
  const al = async (yenile: boolean) => {
    if (mesgul) return;
    if (yenile) {
      const ok = await appConfirm({
        title: 'Bağlantı yenilensin mi?',
        message: 'Eski bağlantı çalışmaz olur; takviminize yeni bağlantıyı yeniden eklemeniz gerekir.',
        confirmText: 'Yenile',
        danger: false,
      });
      if (!ok) return;
    }
    setMesgul(true);
    try {
      const a = await takvimBaglantisi(yenile);
      setAdres(a);
      setDurum({ acik: true, sonOkuma: yenile ? null : durum.sonOkuma });
      await kopyala(a);
    } catch (e: any) {
      hataBildir(e?.message || 'Takvim bağlantısı alınamadı.');
    } finally {
      setMesgul(false);
    }
  };
  const kapat = async () => {
    if (mesgul) return;
    const ok = await appConfirm({
      title: 'Takvim bağlantısı kapatılsın mı?',
      message: 'Telefon takviminiz bir sonraki yenilemede dersleri göstermez. İstediğiniz zaman yeni bağlantı alabilirsiniz.',
      confirmText: 'Kapat',
    });
    if (!ok) return;
    setMesgul(true);
    try {
      await takvimKapat();
      setAdres('');
      setDurum({ acik: false, sonOkuma: null });
      basariBildir('Takvim bağlantısı kapatıldı.');
    } catch (e: any) {
      hataBildir(e?.message || 'Kapatılamadı.');
    } finally {
      setMesgul(false);
    }
  };
  const webcal = adres.replace(/^https?:/, 'webcal:');
  const son = durum.sonOkuma
    ? new Date(durum.sonOkuma).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <Panel
      title="Takvime ekle"
      icon={CalendarPlus}
      id="takvim-aboneligi"
      description="Derslerinizi telefonunuzun takviminde görün. Takvim kendini yaklaşık 6 saatte bir yeniler; bağlantıyı kimseyle paylaşmayın."
    >
      <p className="text-xs text-fg-2">
        {durum.acik
          ? son
            ? `Bağlantınız açık. Takviminizin son güncellemesi: ${son}.`
            : 'Bağlantınız açık. Takviminiz henüz bağlanmadı.'
          : 'Bağlantı yok. "Bağlantı al" ile gizli adresiniz oluşur ve panoya kopyalanır.'}
      </p>
      {adres && (
        <p className="mt-2 break-all rounded-lg border border-line bg-surface-2 px-2 py-1.5 font-mono text-2xs text-fg-2" aria-label="Takvim bağlantısı">
          {adres}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {adres ? (
          <>
            <a className={`${BTN} ui-btn-primary`} href={webcal} id="takvim-telefona-ekle">
              Telefon takvimine ekle
            </a>
            <button type="button" className={`${BTN} ui-btn-secondary`} onClick={() => void kopyala(adres)}>
              Kopyala
            </button>
          </>
        ) : (
          <button type="button" className={`${BTN} ui-btn-primary`} onClick={() => void al(false)} disabled={mesgul} id="takvim-baglanti-al">
            {durum.acik ? 'Bağlantıyı göster' : 'Bağlantı al'}
          </button>
        )}
        {durum.acik && (
          <>
            <button type="button" className={`${BTN} ui-btn-secondary`} onClick={() => void al(true)} disabled={mesgul}>
              Yenile
            </button>
            <button type="button" className={`${BTN} ui-btn-danger-soft`} onClick={() => void kapat()} disabled={mesgul}>
              Kapat
            </button>
          </>
        )}
      </div>
    </Panel>
  );
};
