// ============================================================================
// Aşama 665: öğretmen silme penceresinde "önce devret" ve "silmek yerine Ayrıldı" (yalnız 665 SQL'i kuruluysa görünür)
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, LogOut, Loader2 } from 'lucide-react';
import { SelectBox } from '../../Teacher/FormParts';
import { dataService } from '../../../services/dataService';
import { bildir } from '../../../lib/bildirim';
import { ProgramDevirBolumu } from './ProgramDevirBolumu';
import { gorevOzetiOku, gorevSatirlari, ogretmenDevret, ogretmenAyrildi, type GorevOzeti } from '../../../services/ogretmenDevir';

const CTRL = 'w-full h-8 px-2.5 bg-surface border border-line-strong rounded-lg text-xs text-fg cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand';

export const OgretmenDevirKutusu: React.FC<{ teacherId: string; onAyrildi: () => void }> = ({ teacherId, onAyrildi }) => {
  const [ozet, setOzet] = useState<GorevOzeti | null | undefined>(undefined);
  const [hedef, setHedef] = useState('');
  const [busy, setBusy] = useState<'devret' | 'ayrildi' | null>(null);
  const oku = () => gorevOzetiOku(teacherId).then(setOzet);
  useEffect(() => {
    setOzet(undefined);
    void oku();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherId]);

  const adaylar = useMemo(() => {
    const t = dataService.getAllTeachersInternal().find((x) => x.id === teacherId);
    return dataService
      .getAllTeachersInternal()
      .filter((x) => x.id !== teacherId && x.kurumId && x.kurumId === t?.kurumId && (x.status || 'approved') === 'approved' && !x.isSuspended)
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [teacherId]);

  if (!ozet) return null; // okunuyor ya da kurulu değil: pencere eskisi gibi
  const satirlar = gorevSatirlari({ ...ozet, ders_saati: 0 });

  const devret = async () => {
    if (busy || !hedef) return;
    setBusy('devret');
    try {
      const s = await ogretmenDevret(teacherId, hedef);
      const ad = adaylar.find((x) => x.id === hedef)?.name || '';
      bildir({
        tur: 'basari',
        baslik: `${ad} devraldı`,
        ayrinti: (gorevSatirlari(s).join(', ') || 'Devredilecek görev yoktu') + (s.kocluk_atlanan ? ` · ${s.kocluk_atlanan} koçluk grubu aynı adlı grup olduğu için atlandı` : ''),
      });
      await oku();
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Devredilemedi', ayrinti: e?.message });
    } finally {
      setBusy(null);
    }
  };

  const ayrildi = async () => {
    if (busy) return;
    setBusy('ayrildi');
    try {
      const n = await ogretmenAyrildi(teacherId);
      await dataService.adminToggleUserSuspension(teacherId, true);
      bildir({
        tur: 'basari',
        baslik: 'Öğretmen "Ayrıldı" olarak işaretlendi',
        ayrinti: `Hesap askıya alındı${n ? `, ${n} ders saati bugünden kapandı` : ''}; geçmiş program ve kayıtlar duruyor.`,
      });
      onAyrildi();
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'İşaretlenemedi', ayrinti: e?.message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-lg border border-line bg-surface-2 p-2.5 space-y-2" id="ogretmen-devir">
      {/* Aşama 669: devralan seçimi her zaman görünür (ders programı ve etüt devri için de gerekir) */}
      {satirlar.length > 0 ? (
        <p className="flex items-start gap-1.5 text-xs text-fg-2">
          <ArrowRightLeft className="w-3.5 h-3.5 shrink-0 mt-px text-muted" />
          <span>
            <b>Önce devredin:</b> {satirlar.join(', ')}.
          </span>
        </p>
      ) : (
        <p className="text-xs text-muted" id="ogretmen-devir-yok">
          Devredilecek sınıf öğretmenliği, sınıf-ders ya da koçluk grubu yok.
        </p>
      )}
      {adaylar.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1 min-w-0">
            <SelectBox aria-label="Devralacak öğretmen" value={hedef} onChange={(e) => setHedef(e.target.value)} className={CTRL} id="ogretmen-devir-hedef">
              <option value="">Devralacak öğretmen…</option>
              {adaylar.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {x.branch ? ` · ${x.branch}` : ''}
                </option>
              ))}
            </SelectBox>
          </div>
          {satirlar.length > 0 && (
            <button type="button" onClick={devret} disabled={!hedef || !!busy} className="ui-btn ui-btn-sm ui-btn-secondary h-8 justify-center sm:w-28" id="ogretmen-devir-dugme">
              {busy === 'devret' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRightLeft className="w-3.5 h-3.5" />} Devret
            </button>
          )}
        </div>
      )}
      {ozet.ders_saati > 0 && !hedef && (
        <p className="text-xs text-muted" id="ogretmen-devir-program">
          {ozet.ders_saati} ders programı saati var: devralacak öğretmeni seçin ya da Program kurulumu ekranından verin.
        </p>
      )}
      {hedef && <ProgramDevirBolumu teacherId={teacherId} hedefId={hedef} hedefAd={adaylar.find((x) => x.id === hedef)?.name || ''} onBitti={() => void oku()} />}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1 border-t border-line">
        <p className="flex-1 text-xs text-fg-2">
          <b>Silmek yerine:</b> hesap askıya alınır, program bugünden kapanır; geçmiş program, yoklama ve kayıtlar kalır.
        </p>
        <button type="button" onClick={ayrildi} disabled={!!busy} className="ui-btn ui-btn-sm ui-btn-secondary h-8 justify-center shrink-0" id="ogretmen-ayrildi-dugme">
          {busy === 'ayrildi' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />} Ayrıldı olarak işaretle
        </button>
      </div>
    </div>
  );
};
