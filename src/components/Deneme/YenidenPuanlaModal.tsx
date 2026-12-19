import React, { useMemo, useState } from 'react';
import { Calculator, RefreshCw } from 'lucide-react';
import { Modal } from '../ui/kit';
import { InfoTip } from '../ui/Compact';
import { byUploadOrder, getExam, kaydetDeneme, listResults, type DenemeExam } from '../../services/denemeService';
import { dateTr } from '../../lib/deneme/karneModel';
import { fmtScore, puanYontemiOf, puanYontemiSecenekleri, SECILEBILIR_YONTEMLER, examScoring } from '../../lib/deneme/lgs';
import { OTOMATIK, hedefYontem, yenidenPuanla, type YenidenPuanSonuc } from '../../lib/deneme/yenidenPuanla';
import { useBildirimKanali } from '../../lib/bildirim';

// ============================================================================
// Aşama 784: Denemeler › "Yeniden puanla" — yönetici ve Ölçme Değerlendirme (DenemeAnalizi yalnız !readOnly'de gösterir).
// 1) Yöntem ve denemeler seçilir  2) Önizle: her denemenin eski / yeni ortalama puanı  3) Onayla: sırayla kaydedilir.
// Netler ve cevaplar değişmez. Eski yöntemlere (2023-2024, tek katsayı) dönülemez; onay metni bunu söyler.
// ============================================================================

const sel = 'ui-field w-full text-xs';
const lbl = 'block text-xs font-semibold text-muted mb-1';
const yontemAdi = (v: string) => (v === OTOMATIK ? 'Kendiliğinden' : puanYontemiSecenekleri(v).find((o) => o.v === v)?.label || v);

export const YenidenPuanlaModal: React.FC<{ onClose: () => void; onDone: () => void; exams: DenemeExam[] }> = ({ onClose, onDone, exams }) => {
  const asc = useMemo(() => exams.slice().sort(byUploadOrder), [exams]);
  const [secim, setSecim] = useState<string>(OTOMATIK);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(asc.map((e) => e.id)));
  const [onizleme, setOnizleme] = useState<YenidenPuanSonuc[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [ilerleme, setIlerleme] = useState<string>('');
  const setMsg = useBildirimKanali();

  const secili = asc.filter((e) => picked.has(e.id));
  const toggle = (id: string) => {
    setOnizleme(null);
    setPicked((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const onizle = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const out: YenidenPuanSonuc[] = [];
      for (const [i, e] of secili.entries()) {
        setIlerleme(`${i + 1} / ${secili.length} deneme hesaplanıyor`);
        const [tam, rs] = await Promise.all([getExam(e.id), listResults(e.id)]);
        out.push(yenidenPuanla(tam, rs, secim));
      }
      setOnizleme(out);
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || 'Önizleme hazırlanamadı.' });
    } finally {
      setIlerleme('');
      setBusy(false);
    }
  };

  const uygula = async () => {
    if (!onizleme) return;
    const yapilacak = onizleme.filter((x) => x.degisir);
    setBusy(true);
    setMsg(null);
    let tamam = 0;
    try {
      for (const [i, x] of yapilacak.entries()) {
        setIlerleme(`${i + 1} / ${yapilacak.length} deneme kaydediliyor`);
        await kaydetDeneme(x.exam, x.results, { beklenen: x.exam.updatedAt }); // Aşama 703: tek işlem + çakışma kontrolü
        tamam++;
      }
      setMsg({ ok: true, text: `${tamam} denemenin puanları yeniden hesaplandı.` });
      onDone();
      onClose();
    } catch (err: any) {
      setMsg({ ok: false, text: `${tamam} deneme kaydedildi; sonraki kaydedilemedi: ${err?.message || 'hata'}. Pencereyi kapatıp yeniden önizleyin.` });
      if (tamam) onDone();
      setOnizleme(null);
    } finally {
      setIlerleme('');
      setBusy(false);
    }
  };

  const degisecek = onizleme ? onizleme.filter((x) => x.degisir).length : 0;

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      size="md"
      icon={Calculator}
      tone="brand"
      id="deneme-yeniden-puanla-modal"
      title="Denemeleri yeniden puanla"
      description="Netler değişmez; puan ve puan sırası seçilen yöntemle yeniden hesaplanır."
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={onClose}>
            Vazgeç
          </button>
          {onizleme ? (
            <button type="button" id="deneme-yeniden-puanla-uygula" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy || !degisecek} onClick={() => void uygula()}>
              <RefreshCw className="w-3.5 h-3.5" /> {busy ? ilerleme || 'Kaydediliyor' : `${degisecek} denemeyi yeniden puanla`}
            </button>
          ) : (
            <button type="button" id="deneme-yeniden-puanla-onizle" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy || !secili.length} onClick={() => void onizle()}>
              {busy ? ilerleme || 'Hesaplanıyor' : 'Önizle'}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <div>
          <label htmlFor="deneme-yeniden-puanla-yontem" className={lbl}>
            Puan yöntemi
          </label>
          <select
            id="deneme-yeniden-puanla-yontem"
            className={sel}
            value={secim}
            disabled={busy}
            onChange={(e) => {
              setSecim(e.target.value);
              setOnizleme(null);
            }}
          >
            <option value={OTOMATIK}>Kendiliğinden: Okulistik denemeleri Okulistik puanı, diğerleri 2026</option>
            {SECILEBILIR_YONTEMLER.map((v) => (
              <option key={v} value={v}>
                Hepsi: {yontemAdi(v)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-muted flex items-center gap-1">
            Okulistik denemesi, yayınevi adında "Okulistik" geçen denemedir.
            <InfoTip text="2023-2024 katsayıları ve eski tek katsayılı yöntem kaldırıldı: bu pencereden sonra o yöntemlere dönülemez. 2026, 2025 ve Okulistik arasında istediğiniz zaman yeniden geçebilirsiniz." />
          </p>
        </div>
        <div className="rounded-xl border border-line overflow-hidden" id="deneme-yeniden-puanla-liste">
          <table className="w-full text-xs">
            <thead className="bg-surface-2 text-muted">
              <tr>
                <th className="w-8 px-2 py-1.5">
                  <input
                    type="checkbox"
                    aria-label="Hepsini seç"
                    checked={secili.length === asc.length && asc.length > 0}
                    disabled={busy}
                    onChange={(e) => {
                      setOnizleme(null);
                      setPicked(e.target.checked ? new Set(asc.map((x) => x.id)) : new Set());
                    }}
                  />
                </th>
                <th className="px-2 py-1.5 text-left font-semibold">Deneme</th>
                <th className="px-2 py-1.5 text-left font-semibold">Şimdiki → yeni</th>
                <th className="px-2 py-1.5 text-right font-semibold">Ort. puan</th>
              </tr>
            </thead>
            <tbody>
              {asc.map((e) => {
                const o = onizleme?.find((x) => x.exam.id === e.id);
                const simdi = puanYontemiOf(examScoring(e));
                const yeni = hedefYontem(e, secim);
                return (
                  <tr key={e.id} className="border-t border-line">
                    <td className="px-2 py-1.5 text-center">
                      <input type="checkbox" aria-label={`${e.name} seç`} checked={picked.has(e.id)} disabled={busy} onChange={() => toggle(e.id)} />
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="font-semibold text-strong block truncate max-w-[16rem]">{e.name}</span>
                      <span className="text-muted">{[e.publisher, e.examDate ? dateTr(e.examDate) : ''].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="px-2 py-1.5 text-muted">
                      {yontemAdi(simdi)} → <span className={simdi === yeni ? '' : 'font-semibold text-strong'}>{yontemAdi(yeni)}</span>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {o ? (
                        <span>
                          {fmtScore(o.eskiOrt)} → <b className="text-strong">{fmtScore(o.yeniOrt)}</b>
                        </span>
                      ) : (
                        <span className="text-subtle">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {onizleme && (
          <p role="status" className="rounded-xl bg-info-soft text-info-fg px-3 py-2 font-semibold" id="deneme-yeniden-puanla-ozet">
            {degisecek
              ? `${degisecek} denemenin puanı değişecek${onizleme.length - degisecek ? `, ${onizleme.length - degisecek} deneme zaten bu yöntemde` : ''}. Netler ve cevaplar aynı kalır.`
              : 'Seçilen denemeler zaten bu yöntemle puanlanmış.'}
          </p>
        )}
      </div>
    </Modal>
  );
};
