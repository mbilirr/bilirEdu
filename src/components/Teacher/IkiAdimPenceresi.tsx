// ============================================================================
// Aşama 440: profil menüsü › İki adımlı doğrulama (öğretmen, idare). Açma / kapatma Yönetim'deki panelle AYNI bileşen
// (IkiAdimPanel, gömülü); yalnız açılınca yüklenir. Kodsuz oturumu veritabanı reddeder (sql/440).
// ============================================================================
import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Modal } from '../ui/kit';
import { IkiAdimPanel } from '../Admin/IkiAdimPanel';

export const IkiAdimPenceresi: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Modal open onClose={onClose} size="md" icon={ShieldCheck} tone="brand" title="İki adımlı doğrulama" id="iki-adim-pencere">
    <IkiAdimPanel gomulu />
  </Modal>
);

export default IkiAdimPenceresi;
