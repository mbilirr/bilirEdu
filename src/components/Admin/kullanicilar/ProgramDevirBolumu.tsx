// ============================================================================
// Aşama 669: devralan seçilince "Ders programı ve etütler" bölümü: başlangıç tarihi + önizleme + devret.
// 669 SQL'i kurulu değilse hiç görünmez (pencere 665'teki gibi kalır).
// ============================================================================
import React, { useEffect, useState } from 'react';
import { CalendarClock, Loader2, AlertTriangle } from 'lucide-react';
import { bildir } from '../../../lib/bildirim';
import { bugunYmd } from '../../../lib/kocluk';
import { gunEkle } from '../../../lib/veliArama';
import { devirOnizle, programDevret, programDevirYazisi, gunKisa, type DevirOnizleme } from '../../../services/ogretmenDevir';

export const ProgramDevirBolumu: React.FC<{ teacherId: string; hedefId: string; hedefAd: string; onBitti: () => void }> = ({ teacherId, hedefId, hedefAd, onBitti }) => {
  const bugun = bugunYmd();
  const [bas, setBas] = useState(bugun);
  const [onizleme, setOnizleme] = useState<DevirOnizleme | null | undefined>(undefined);
  const [hata, setHata] = useState('');
  const [busy, setBusy] = useState(false);

  const oku = () => {
    setHata('');
    return devirOnizle(teacherId, hedefId, bas)
      .then(setOnizleme)
      .catch((e: any) => {
        setOnizleme(undefined);
        setHata(e?.message || 'Önizleme alınamadı.');
      });
  };
  useEffect(() => {
    void oku();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherId, hedefId, bas]);

  if (onizleme === null) return null; // kurulu değil
  const program = onizleme?.program || [];
  const etut = onizleme?.etut || [];
  const gecer = program.filter((p) => !p.cakisma).length + etut.filter((e) => !e.cakisma).length;

  const devret = async () => {
    if (busy || !gecer) return;
    setBusy(true);
    try {
      const s = await programDevret(teacherId, hedefId, bas);
      bildir({ tur: 'basari', baslik: `${hedefAd} ders programını devraldı`, ayrinti: programDevirYazisi(s) });
      await oku();
      onBitti();
    } catch (e: any) {
      bildir({ tur: 'hata', baslik: 'Devredilemedi', ayrinti: e?.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5 pt-1 border-t border-line" id="program-devir">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <p className="flex-1 flex items-start gap-1.5 text-xs text-fg-2">
          <CalendarClock className="w-3.5 h-3.5 shrink-0 mt-px text-muted" />
          <span>
            <b>Ders programı ve etütler:</b> seçilen tarihten itibaren {hedefAd || 'devralana'} geçer; önceki haftalar ve yoklamalar aynen kalır.
          </span>
        </p>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-fg-2 shrink-0">
          Başlangıç
          <input type="date" className="ui-field h-8 w-36 text-xs" value={bas} min={bugun} max={gunEkle(bugun, 365)} onChange={(e) => e.target.value && setBas(e.target.value)} disabled={busy} id="program-devir-tarih" />
        </label>
      </div>
      {hata && <p className="text-xs text-danger-fg">{hata}</p>}
      {onizleme && (program.length > 0 || etut.length > 0) ? (
        <>
          <ul className="max-h-32 overflow-y-auto text-xs text-fg-2 space-y-0.5" id="program-devir-liste">
            {program.map((p, i) => (
              <li key={`p${i}`} className={p.cakisma ? 'text-muted line-through' : ''}>
                {gunKisa(p.gun)} {p.sira}. ders · {p.sinif} {p.ders}
                {p.ilk !== bas ? ` (${p.ilk} itibarıyla)` : ''}
                {p.cakisma && <span> — çakışma: {p.cakisma}</span>}
              </li>
            ))}
            {etut.map((e, i) => (
              <li key={`e${i}`} className={e.cakisma ? 'text-muted line-through' : ''}>
                Etüt {e.tarih} {e.saat} · {e.ders}
                {e.cakisma && <span> — {onizleme.idare ? 'idareciye etüt verilmez' : 'aynı saatte etüdü var'}</span>}
              </li>
            ))}
          </ul>
          {gecer < program.length + etut.length && (
            <p className="flex items-center gap-1 text-xs text-muted">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Üstü çizili olanlar atlanır; onları Program kurulumu ya da etüt ekranından verin.
            </p>
          )}
          <button type="button" onClick={devret} disabled={!gecer || busy} className="ui-btn ui-btn-sm ui-btn-secondary h-8 justify-center" id="program-devir-dugme">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarClock className="w-3.5 h-3.5" />} {gecer} kaydı devret
          </button>
        </>
      ) : (
        onizleme && <p className="text-xs text-muted">Bu tarihten sonra devredilecek ders saati ya da etüt yok.</p>
      )}
    </div>
  );
};
