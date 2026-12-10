// ============================================================================
// Aşama 668: Yönetim › Güvenlik — giriş güvenliği (hatalı girişler, kilitler, uyarılar) ve iki adımlı doğrulama tek yerde.
//  - Kurum yöneticisi: kaç hesapta iki adım açık + Giriş güvenliği (eskiden Kurum ayarları altında)
//  - Sistem sahibi: kendi iki adımı (eskiden Yedek ve bakım'da) + kendi alanının giriş güvenliği (eskiden Bildirim ve SMS'te)
// Bileşenler aynı; yalnız yerleri değişti.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { GirisGuvenligiPanel } from './GirisGuvenligiPanel';
import { IkiAdimPanel } from './IkiAdimPanel';
import { ikiAdimListesi } from '../../lib/ikiAdim';
import { dataService } from '../../services/dataService';

const IkiAdimDurumu: React.FC = () => {
  const [sayi, setSayi] = useState<number | null>(null);
  useEffect(() => {
    let iptal = false;
    ikiAdimListesi(null).then((l) => !iptal && setSayi(l.size));
    return () => {
      iptal = true;
    };
  }, []);
  const toplam = dataService.getAllTeachersInternal().filter((t) => t.kurumId && t.kurumId === dataService.getMyKurum().kurumId).length;
  return (
    <section className="ui-card ui-card-pad space-y-1.5" id="guvenlik-iki-adim">
      <h3 className="text-xs font-bold text-fg flex items-center gap-1.5">
        <KeyRound className="w-3.5 h-3.5 text-brand-fg" /> İki adımlı doğrulama
      </h3>
      <p className="text-xs text-fg-2">
        {sayi === null ? 'Okunuyor…' : `${sayi} hesapta açık${toplam ? ` (${toplam} öğretmen hesabından)` : ''}.`}
      </p>
      <p className="text-xs text-muted">
        Her kişi kendi profil menüsünden açar. Telefonunu kaybeden kişinin iki adımı Öğretmen hesapları listesinden sıfırlanır.
      </p>
    </section>
  );
};

export const GuvenlikSayfasi: React.FC<{ sahip?: boolean }> = ({ sahip = false }) => (
  <div className="space-y-3" id="yonetim-guvenlik">
    {sahip ? <IkiAdimPanel /> : <IkiAdimDurumu />}
    <GirisGuvenligiPanel />
  </div>
);
