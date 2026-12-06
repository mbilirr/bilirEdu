import React, { useState } from 'react';
import { MailCheck, Users } from 'lucide-react';
import { Modal, cx } from '../ui/kit';
import { planSonucunuGonder, weekRangeLabel, type PlanRaporSonucu } from '../../services/studyPlanService';

// ============================================================================
// Aşama 546: Plan sonucunu elle gönder
//  * 20:00 sonuç raporu gitmediyse (ya da beklemeden) öğretmen kendisi gönderir.
//  * Rapor öğretmene gider; "Velilere de" işaretliyse her veliye yalnız kendi çocuğunun sonucu.
//  * Raporu almış olana ikinci kez gitmez (sunucuda tek seferlik kayıt); yalnız almamış olanlara gider.
// ============================================================================

export const PlanSonucPenceresi: React.FC<{
  weekStart: string;
  /** Verilirse yalnız bu öğrencilerin gönderimleri; verilmezse o haftaki bütün gönderimlerim */
  studentIds?: string[];
  aciklama: string;
  onClose: () => void;
}> = ({ weekStart, studentIds, aciklama, onClose }) => {
  const [veli, setVeli] = useState(true);
  const [faz, setFaz] = useState<'form' | 'gidiyor' | 'bitti'>('form');
  const [sonuc, setSonuc] = useState<PlanRaporSonucu | null>(null);

  const gonder = async () => {
    if (faz !== 'form') return;
    setFaz('gidiyor');
    try {
      setSonuc(await planSonucunuGonder(weekStart, studentIds || null, veli));
    } catch (e: any) {
      setSonuc({ ok: false, error: e?.message || 'Gönderilemedi.' });
    }
    setFaz('bitti');
  };

  const satirlar: Array<{ ton: 'success' | 'warning' | 'danger'; metin: string }> = [];
  if (sonuc) {
    if (!sonuc.ok) satirlar.push({ ton: 'danger', metin: sonuc.error || 'Gönderilemedi.' });
    else if (sonuc.notConfigured) satirlar.push({ ton: 'danger', metin: 'E-posta hesabı ayarlanmamış (profil menüsü › E-posta Ayarları).' });
    else {
      const o = sonuc.ogretmen || { sent: 0, skipped: 0, failed: 0 };
      const v = sonuc.veli || { sent: 0, skipped: 0, failed: 0, noParentEmail: 0 };
      if (o.sent) satirlar.push({ ton: 'success', metin: 'Sonuç raporu size gönderildi.' });
      else if (o.skipped) satirlar.push({ ton: 'warning', metin: 'Sonuç raporu size daha önce gönderilmişti.' });
      if (veli) {
        if (v.sent) satirlar.push({ ton: 'success', metin: `${v.sent} veliye sonuç gönderildi.` });
        if (v.skipped) satirlar.push({ ton: 'warning', metin: `${v.skipped} veli sonucu daha önce almıştı.` });
        if (v.noParentEmail) satirlar.push({ ton: 'warning', metin: `${v.noParentEmail} öğrencinin kayıtlı veli e-postası yok.` });
      }
      const hata = o.failed + (veli ? v.failed : 0);
      if (hata) satirlar.push({ ton: 'danger', metin: `${hata} e-posta gönderilemedi${sonuc.errors && sonuc.errors[0] ? `: ${sonuc.errors[0]}` : '.'}` });
      if (sonuc.remaining) satirlar.push({ ton: 'danger', metin: `${sonuc.remaining} e-posta sırada kaldı; yeniden gönderin, gidenlere ikinci kez gitmez.` });
      if (!satirlar.length) satirlar.push({ ton: 'warning', metin: 'Gönderilecek kimse bulunamadı.' });
    }
  }
  const tonCls = { success: 'text-success-fg', warning: 'text-warning-fg', danger: 'text-danger-fg' } as const;

  return (
    <Modal
      open
      id="plan-sonuc-modal"
      onClose={() => faz !== 'gidiyor' && onClose()}
      closeOnBackdrop={faz !== 'gidiyor'}
      icon={MailCheck}
      size="sm"
      title="Sonucu gönder"
      description={`${aciklama} · ${weekRangeLabel(weekStart)}`}
      footer={
        faz === 'form' ? (
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm w-28" onClick={onClose}>
              Vazgeç
            </button>
            <button type="button" id="plan-sonuc-gonder" className="ui-btn ui-btn-primary ui-btn-sm w-28" onClick={() => void gonder()}>
              <MailCheck className="w-3.5 h-3.5" /> Gönder
            </button>
          </>
        ) : (
          <button type="button" id="plan-sonuc-kapat" className="ui-btn ui-btn-primary ui-btn-sm w-28" disabled={faz === 'gidiyor'} onClick={onClose}>
            {faz === 'gidiyor' ? 'Gönderiliyor…' : 'Kapat'}
          </button>
        )
      }
    >
      {faz === 'bitti' ? (
        <ul id="plan-sonuc-sonuc" className="space-y-1.5 text-sm">
          {satirlar.map((s, i) => (
            <li key={i} className={tonCls[s.ton]}>
              {s.metin}
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted">Planın yapılan / yapılmayan görev özeti şimdi e-postayla gider. Raporu almış olana ikinci kez gitmez.</p>
          <label className={cx('flex items-start gap-2.5 cursor-pointer rounded-xl border px-3 py-2.5', veli ? 'border-brand bg-brand-soft/40' : 'border-line')}>
            <input type="checkbox" id="plan-sonuc-veli" checked={veli} disabled={faz !== 'form'} onChange={(e) => setVeli(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--color-brand)]" />
            <span className="text-sm">
              <span className="font-semibold text-fg inline-flex items-center gap-1.5">
                <Users className="w-4 h-4" /> Velilere de gönder
              </span>
              <span className="block text-xs text-muted">Her veliye yalnız kendi çocuğunun sonucu gider.</span>
            </span>
          </label>
        </div>
      )}
    </Modal>
  );
};
