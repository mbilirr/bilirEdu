// Aşama 779 (Mustafa, 18 Ara): Haftalık Plan › Seç › Toplu Düzenle. Seçilen görevlerin (çoğu zaman aynı ders) soru
// sayısı, kitabı, notu ya da dersi tek seferde değişir. Boş bırakılan alan DEĞİŞMEZ (her görev kendi değerini korur).
import React, { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Modal } from '../ui/kit';
import { planDayName } from '../../services/studyPlanService';

export interface TopluDegisim {
  questionCount?: number;
  book?: string;
  note?: string;
  subject?: string;
}

interface Gorev {
  key: string;
  day: number;
  subject: string;
}

const GUN_KISA: Record<string, string> = { Pazartesi: 'Pzt', Salı: 'Sal', Çarşamba: 'Çar', Perşembe: 'Per', Cuma: 'Cum', Cumartesi: 'Cmt', Pazar: 'Paz' };

export const PlanTopluDuzenle: React.FC<{
  weekStart: string;
  gorevler: Gorev[];
  dersler: string[];
  onClose: () => void;
  onKaydet: (d: TopluDegisim) => Promise<void>;
}> = ({ weekStart, gorevler, dersler, onClose, onKaydet }) => {
  const [soru, setSoru] = useState('');
  const [kitap, setKitap] = useState('');
  const [not, setNot] = useState('');
  const [ders, setDers] = useState('');
  const [kayit, setKayit] = useState(false);
  const [hata, setHata] = useState('');

  const dersAdlari = [...new Set(gorevler.map((g) => g.subject))];
  const gunler = [...new Set(gorevler.map((g) => g.day))].sort((a, b) => a - b).map((d) => GUN_KISA[planDayName(weekStart, d)] || planDayName(weekStart, d).slice(0, 3));
  const degisim: TopluDegisim = {};
  if (soru.trim() !== '') degisim.questionCount = Math.max(0, Math.min(2000, parseInt(soru, 10) || 0));
  if (kitap.trim()) degisim.book = kitap.trim();
  if (not.trim()) degisim.note = not.trim();
  if (ders) degisim.subject = ders;
  const bos = Object.keys(degisim).length === 0;

  const kaydet = async () => {
    if (bos || kayit) return;
    setKayit(true);
    setHata('');
    try {
      await onKaydet(degisim);
    } catch (e: any) {
      setHata(e?.message || 'Görevler güncellenemedi.');
      setKayit(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      id="plan-toplu-duzenle-pencere"
      icon={Pencil}
      tone="brand"
      title={`${gorevler.length} Görevi Düzenle`}
      description={`${dersAdlari.join(', ')} · ${gunler.join(', ')} · Boş bırakılan alan değişmez`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose} disabled={kayit}>
            Vazgeç
          </button>
          <button type="button" id="plan-toplu-kaydet" className="ui-btn ui-btn-primary" disabled={bos || kayit} onClick={() => void kaydet()}>
            {kayit ? 'Kaydediliyor…' : `${gorevler.length} Görevi Kaydet`}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="ui-eyebrow">Soru Sayısı</span>
          <input
            id="plan-toplu-soru"
            type="text"
            inputMode="numeric"
            className="ui-field h-8 w-full"
            placeholder="Değiştirme"
            value={soru}
            onChange={(e) => setSoru(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </label>
        <label className="block space-y-1">
          <span className="ui-eyebrow">Kitap</span>
          <input id="plan-toplu-kitap" type="text" className="ui-field h-8 w-full" placeholder="Değiştirme" maxLength={160} value={kitap} onChange={(e) => setKitap(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="ui-eyebrow">Not</span>
          <input id="plan-toplu-not" type="text" className="ui-field h-8 w-full" placeholder="Değiştirme" maxLength={1000} value={not} onChange={(e) => setNot(e.target.value)} />
        </label>
        {dersler.length > 0 && (
          <label className="block space-y-1">
            <span className="ui-eyebrow">Ders</span>
            <select id="plan-toplu-ders" className="ui-field h-8 w-full" value={ders} onChange={(e) => setDers(e.target.value)}>
              <option value="">Değiştirme</option>
              {dersler.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        )}
        {hata && (
          <div role="alert" className="rounded-xl bg-danger-soft text-danger-fg px-3 py-2 text-xs font-semibold">
            {hata}
          </div>
        )}
      </div>
    </Modal>
  );
};
