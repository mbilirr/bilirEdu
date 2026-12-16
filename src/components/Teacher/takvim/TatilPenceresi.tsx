// Aşama 726: akademik takvimden tatil günleri (Ders programı bölümü kapalı kurumda da). Tablo ve kural aynı
// (kurum_ders_tatil, ders_tatil_ekle / ders_tatil_sil): Ders yönetimindeki tatil kartının kendisi açılır, ikinci bir
// tatil ekranı yazılmadı. Yetki sunucuda: kurum yöneticisi + "Ders programı" görev alanı.
import React from 'react';
import { CalendarOff } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { DersTakvimPanel } from '../../Admin/DersTakvimPanel';

export const TatilPenceresi: React.FC<{ acik: boolean; kurumId: string; onClose: () => void }> = ({ acik, kurumId, onClose }) => (
  <Modal open={acik} onClose={onClose} icon={CalendarOff} title="Tatil günleri" description="Takvimde gri gösterilir; tatile etkinlik konunca uyarı çıkar." id="akt-tatil-pencere" yan>
    <DersTakvimPanel kurumId={kurumId} devam={false} />
  </Modal>
);
export default TatilPenceresi;
