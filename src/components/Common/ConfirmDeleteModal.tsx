import React, { useEffect, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { Modal } from '../ui/kit';
import { onayEslesir } from '../../lib/silmeOnayi'; // Aşama 683

// Aşama 190: ortak Modal üzerine taşındı. Esc ve arka plana tıklama yalnız bu pencereyi kapatır,
// arka plan kaymaz, düğmeler sistemdeki alt düğmelerle aynı boyda. Onay penceresi her zaman en üstte açılır.
interface ConfirmDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  itemBadge?: string;
  confirmButtonText?: string;
  isDanger?: boolean;
  /** Aşama 662: açıklamanın altına ek içerik (ör. silme etki özeti) */
  children?: React.ReactNode;
  /** Aşama 683: verilirse silme düğmesi bu metin (kişinin adı ya da SİL) yazılmadan açılmaz */
  onayMetni?: string;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  itemBadge,
  confirmButtonText = 'Evet, Sil',
  isDanger = true,
  children,
  onayMetni,
}) => {
  const [yazilan, setYazilan] = useState('');
  useEffect(() => {
    if (!isOpen) setYazilan(''); // her açılışta boş başlar
  }, [isOpen]);
  const onayli = onayEslesir(yazilan, onayMetni);
  return (
  <Modal
    open={isOpen}
    onClose={onClose}
    size="sm"
    icon={AlertTriangle}
    tone={isDanger ? 'danger' : 'warning'}
    title={title}
    description={
      itemBadge ? (
        <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold bg-surface-2 text-fg-2 border border-line">{itemBadge}</span>
      ) : undefined
    }
    layerClass="z-(--z-pencere-ust)"
    footer={
      <>
        <button type="button" autoFocus onClick={onClose} className="ui-btn ui-btn-secondary">
          Vazgeç
        </button>
        <button
          type="button"
          disabled={!onayli}
          onClick={() => {
            if (!onayli) return;
            onConfirm();
            onClose();
          }}
          className={isDanger ? 'ui-btn ui-btn-danger' : 'ui-btn ui-btn-warning'}
        >
          <Trash2 /> {confirmButtonText}
        </button>
      </>
    }
  >
    <p className="text-xs text-fg-2 leading-relaxed">{description}</p>
    {children}
    {onayMetni ? (
      <label className="block space-y-1 pt-2" htmlFor="kalici-silme-onayi">
        <span className="block text-xs text-fg-2">
          Kalıcı silmek için <b className="text-fg">{onayMetni}</b> yazın:
        </span>
        <input
          id="kalici-silme-onayi"
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={yazilan}
          onChange={(e) => setYazilan(e.target.value)}
          className="ui-input w-full h-8 min-h-0 py-0 text-xs bg-surface"
        />
      </label>
    ) : null}
  </Modal>
  );
};
