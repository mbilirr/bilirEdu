// ============================================================================
// Aşama 666: Excel penceresinde "Son yüklemeler" — son 7 günün yüklemeleri ve tek seferde geri alma
// Geri alma o yüklemeyle eklenip hâlâ duran öğrencileri (giriş hesaplarıyla) mevcut silme işlemiyle siler.
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { History, Loader2, Undo2 } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { ConfirmDeleteModal } from '../../Common/ConfirmDeleteModal';
import { SilmeEtkisi } from '../../Common/SilmeEtkisi';
import { dataService } from '../../../services/dataService';
import { bildir } from '../../../lib/bildirim';
import { yuklemeleriOku, yuklemeOgrencileri, yuklemeKapat, type Yukleme } from '../../../services/ogrenciYukleme';

const zamanYaz = (t: string) => (t ? new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

export const SonYuklemeler: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [liste, setListe] = useState<Yukleme[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [secili, setSecili] = useState<{ y: Yukleme; ids: string[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const oku = useCallback(() => {
    setHata(null);
    yuklemeleriOku()
      .then(setListe)
      .catch((e) => setHata(e?.message || 'Liste okunamadı.'));
  }, []);
  useEffect(oku, [oku]);

  const sec = async (y: Yukleme) => {
    if (busy) return;
    setBusy(y.id);
    try {
      const ids = await yuklemeOgrencileri(y.id);
      if (!ids.length) {
        await yuklemeKapat(y.id);
        bildir({ tur: 'bilgi', baslik: 'Bu yüklemenin öğrencileri zaten silinmiş' });
        oku();
      } else setSecili({ y, ids });
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Okunamadı', ayrinti: e?.message });
    } finally {
      setBusy(null);
    }
  };

  const geriAl = async () => {
    if (!secili) return;
    const { y, ids } = secili;
    setSecili(null);
    setBusy(y.id);
    try {
      await dataService.deleteStudents(ids);
      await yuklemeKapat(y.id);
      bildir({ tur: 'basari', baslik: `Yükleme geri alındı: ${ids.length} öğrenci silindi` });
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Geri alınamadı', ayrinti: e?.message });
    } finally {
      setBusy(null);
      oku();
    }
  };

  return (
    <>
      <Modal open onClose={onClose} icon={History} title="Son yüklemeler" description="Son 7 günde Excel ile eklenen öğrenciler" size="md" id="son-yuklemeler">
        {hata ? (
          <p role="alert" className="text-xs font-semibold text-danger-fg">
            {hata}
          </p>
        ) : liste === null ? (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Okunuyor…
          </p>
        ) : liste.length === 0 ? (
          <p className="text-xs text-muted" id="son-yuklemeler-bos">
            Son 7 günde Excel ile yükleme yok.
          </p>
        ) : (
          <ul className="rounded-lg border border-line divide-y divide-line" id="son-yuklemeler-liste">
            {liste.map((y) => (
              <li key={y.id} className="flex items-center gap-2 px-2.5 py-1.5" data-yukleme={y.id}>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-semibold text-fg truncate">{y.dosya || 'Excel yüklemesi'}</span>
                  <span className="block text-xs text-muted truncate">
                    {zamanYaz(y.tarih)}
                    {y.kim ? ` · ${y.kim}` : ''} · {y.sayi} öğrenci{y.mevcut !== y.sayi ? ` (${y.mevcut} duruyor)` : ''}
                  </span>
                </span>
                {y.geriAlindi ? (
                  <span className="ui-chip ui-chip-neutral shrink-0">Geri alındı</span>
                ) : (
                  <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary h-8 shrink-0" onClick={() => sec(y)} disabled={!!busy || y.mevcut === 0} data-geri-al={y.id}>
                    {busy === y.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Undo2 className="w-3.5 h-3.5" />} Geri al
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <ConfirmDeleteModal
        isOpen={!!secili}
        onClose={() => setSecili(null)}
        onConfirm={geriAl}
        title="Yüklemeyi Geri Al"
        itemBadge={secili ? `${secili.ids.length} öğrenci` : undefined}
        description={`Bu yüklemeyle eklenip hâlâ duran ${secili?.ids.length || 0} öğrenci ve giriş hesapları kalıcı olarak silinecek. Bu işlem geri alınamaz.`}
        confirmButtonText="Geri Al ve Sil"
      >
        {secili && <SilmeEtkisi tur="ogrenci" ids={secili.ids} id="yukleme-geri-al-etki" />}
      </ConfirmDeleteModal>
    </>
  );
};
