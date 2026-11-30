// ============================================================================
// Aşama 430: Haftam › İDARE TOPLU YÜKLEME — birden çok Word dosyası. Her dosyanın dersi, sınıfı ve haftası dosyadan
// bulunur (satırda değiştirilebilir); "Gidecek" sütunu planın kimlere gideceğini göndermeden önce gösterir
// (Kişiler › Sınıflar ve dersler; ataması olmayan öğretmende branş + sınıf yetkisi). Dosyalar sırayla okunur.
// ============================================================================
import React, { useMemo, useState } from 'react';
import { Send, Upload } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { basariBildir } from '../../../lib/bildirim';
import { dersAnahtari, planOzeti, tarihAraligiYazi } from '../../../lib/dersPlani/hafta';
import { ciktiKisaAd } from '../../../lib/dersPlani/rehber';
import { haftamTopluGonder, type HaftamDagitim, type HaftamPlanSatir, type PlanGirdi } from '../../../services/haftamService';
import { haftaCoz, haftaDegeri, haftaTarihleri, planDosyasiOku, type OkunanPlan } from './planOku';
import { BTN } from './parcalar';

type Satir = OkunanPlan & { id: string; haftaV: string };
type Durum = { ton: 'success' | 'warning' | 'danger'; yazi: string; gider: boolean };

export const TopluYukle: React.FC<{ dagitim: HaftamDagitim; mevcut: HaftamPlanSatir[]; onClose: () => void; onGonderildi: () => void }> = ({ dagitim, mevcut, onClose, onGonderildi }) => {
  const [satirlar, setSatirlar] = useState<Satir[]>([]);
  const [okunuyor, setOkunuyor] = useState(0);
  const [gonderiliyor, setGonderiliyor] = useState<number | null>(null);
  const [hatalar, setHatalar] = useState<Array<{ dosya: string; mesaj: string }>>([]);
  const dersler = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of dagitim.atamalar) if (!m.has(a.anahtar)) m.set(a.anahtar, a.ders);
    return [...m.entries()].map(([anahtar, ders]) => ({ anahtar, ders })).sort((a, b) => a.ders.localeCompare(b.ders, 'tr'));
  }, [dagitim]);
  const duzeyler = useMemo(() => [...new Set(dagitim.atamalar.map((a) => a.duzey))].sort((a, b) => a - b), [dagitim]);
  const alicilar = (ders: string, duzey: number | null) => dagitim.atamalar.find((a) => a.anahtar === dersAnahtari(ders) && a.duzey === duzey)?.ogretmenler || [];

  const oku = async (files: FileList) => {
    const l = [...files];
    setOkunuyor((n) => n + l.length);
    setHatalar([]);
    for (const f of l) {
      const o = await planDosyasiOku(f);
      const bilinen = dersler.find((d) => d.anahtar === dersAnahtari(o.ders));
      const s: Satir = { ...o, ders: bilinen?.ders || o.ders, id: `${f.name}-${f.size}-${f.lastModified}`, haftaV: haftaDegeri(o.hafta) };
      setSatirlar((x) => [...x.filter((y) => y.id !== s.id), s]);
      setOkunuyor((n) => n - 1);
    }
  };
  const degistir = (id: string, d: Partial<Satir>) => setSatirlar((x) => x.map((s) => (s.id === id ? { ...s, ...d } : s)));
  const kaldir = (id: string) => setSatirlar((x) => x.filter((s) => s.id !== id));
  const durum = (s: Satir): Durum => {
    if (s.hata) return { ton: 'danger', yazi: s.hata, gider: false };
    const t = haftaTarihleri(dagitim.yil_bas, haftaCoz(s.haftaV));
    if (!s.ders || s.duzey == null || !t) return { ton: 'warning', yazi: 'Seçim eksik', gider: false };
    if (!alicilar(s.ders, s.duzey).length) return { ton: 'warning', yazi: 'Öğretmen yok', gider: false };
    if (mevcut.some((k) => k.kaynak === 'idare' && k.ders_anahtar === dersAnahtari(s.ders) && k.sinif_duzeyi === s.duzey && k.hafta_bas === t.bas))
      return { ton: 'warning', yazi: 'Yerine geçer', gider: true };
    return { ton: 'success', yazi: 'Hazır', gider: true };
  };
  const hazir = satirlar.filter((s) => durum(s).gider);
  const kisi = new Set(hazir.flatMap((s) => alicilar(s.ders, s.duzey).map((t) => t.id))).size;

  const gonder = async () => {
    const girdi: PlanGirdi[] = hazir.map((s) => {
      const t = haftaTarihleri(dagitim.yil_bas, haftaCoz(s.haftaV))!;
      return { ders: s.ders, sinif_duzeyi: s.duzey!, hafta_bas: t.bas, hafta_bit: t.bit, dosya_adi: s.dosya, ozet: planOzeti(s.plan!), plan: s.plan! };
    });
    setGonderiliyor(0);
    try {
      const r = await haftamTopluGonder(girdi, setGonderiliyor);
      const gonderilen = r.eklendi + r.degisti;
      if (gonderilen) basariBildir(`${gonderilen} plan gönderildi`, `${kisi} öğretmenin Haftam sayfasına gitti${r.degisti ? ` · ${r.degisti} plan yenilendi` : ''}.`);
      if (r.hatalar.length) {
        setHatalar(r.hatalar);
        const gidenler = new Set(girdi.map((g) => g.dosya_adi).filter((d) => !r.hatalar.some((h) => h.dosya === d)));
        setSatirlar((x) => x.filter((s) => !gidenler.has(s.dosya)));
        onGonderildi();
      } else {
        onGonderildi();
        onClose();
      }
    } catch (e) {
      setHatalar([{ dosya: '', mesaj: e instanceof Error ? e.message : 'Planlar gönderilemedi.' }]);
    } finally {
      setGonderiliyor(null);
    }
  };

  /** Satırın üç seçimi (telefonda yan yana, bilgisayarda tablo hücrelerinde) */
  const secimler = (s: Satir): Record<'ders' | 'sinif' | 'hafta', React.ReactNode> => ({
    ders: (
      <select aria-label="Ders" className="ui-field h-8 w-full text-xs" value={s.ders} onChange={(e) => degistir(s.id, { ders: e.target.value })}>
        <option value="">Seçiniz</option>
        {[...new Set([...dersler.map((d) => d.ders), s.ders].filter(Boolean))].map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
    ),
    sinif: (
      <select aria-label="Sınıf" className="ui-field h-8 w-full text-xs" value={s.duzey ?? ''} onChange={(e) => degistir(s.id, { duzey: e.target.value ? Number(e.target.value) : null })}>
        <option value="">Sınıf</option>
        {[...new Set([...duzeyler, ...(s.duzey != null ? [s.duzey] : [])])].sort((a, b) => a - b).map((n) => (
          <option key={n} value={n}>
            {n}.
          </option>
        ))}
      </select>
    ),
    hafta: (
      <select aria-label="Hafta" className="ui-field h-8 w-full text-xs" value={s.haftaV} onChange={(e) => degistir(s.id, { haftaV: e.target.value })}>
        <option value="">Hafta</option>
        {s.hafta.length > 1 && <option value={haftaDegeri(s.hafta)}>{s.hafta.join('–')}.</option>}
        {Array.from({ length: 40 }, (_, i) => i + 1).map((h) => {
          const t = haftaTarihleri(dagitim.yil_bas, [h])!;
          return (
            <option key={h} value={String(h)}>
              {h}. · {tarihAraligiYazi(t.bas, t.bit)}
            </option>
          );
        })}
      </select>
    ),
  });
  const ozet = (s: Satir) => (s.plan ? `${s.plan.dersler.length} ders · ${s.plan.ciktilar.map((c) => ciktiKisaAd(c.ad)).join(' · ') || '—'}` : '—');

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      icon={Upload}
      title="Planları toplu yükle"
      description="Ders, sınıf ve hafta dosyadan bulunur; plan o derse o düzeyde giren öğretmenlere gider"
      id="haftam-toplu"
      footer={
        <div className="flex items-center gap-2 w-full">
          <span className="text-xs text-muted tabular-nums">
            {gonderiliyor != null ? `Gönderiliyor… ${gonderiliyor}/${hazir.length}` : `${hazir.length} plan → ${kisi} öğretmen`}
          </span>
          <span className="ml-auto" />
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={onClose} disabled={gonderiliyor != null}>
            Vazgeç
          </button>
          <button type="button" className={cx(BTN, 'ui-btn-primary w-32')} disabled={!hazir.length || okunuyor > 0 || gonderiliyor != null} onClick={() => void gonder()}>
            <Send className="w-3.5 h-3.5" />
            Gönder ({hazir.length})
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <label className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong bg-surface-2/50 px-4 py-5 text-center cursor-pointer hover:bg-surface-2 hover:border-brand/50 transition-colors">
          <Upload className="w-5 h-5 text-muted" />
          <span className="text-sm font-semibold text-fg">{okunuyor ? `Okunuyor… (${okunuyor})` : 'Word dosyalarını seçin (birden çok)'}</span>
          <span className="text-2xs text-muted">Her branşın planları birlikte seçilebilir: “6.sınıf türkçe 7.hafta”, “7. Sınıf Matematik 3. Hafta”…</span>
          <input type="file" accept=".docx" multiple className="sr-only" onChange={(e) => e.target.files && void oku(e.target.files)} />
        </label>
        {hatalar.length > 0 && (
          <ul className="rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger-fg space-y-0.5">
            {hatalar.map((h, i) => (
              <li key={i}>
                {h.dosya ? <b>{h.dosya}: </b> : null}
                {h.mesaj}
              </li>
            ))}
          </ul>
        )}
        {satirlar.length > 0 && (
          <>
            <ul className="sm:hidden space-y-2">
              {satirlar.map((s) => {
                const d = durum(s);
                const al = alicilar(s.ders, s.duzey);
                return (
                  <li key={s.id} className="rounded-xl border border-line p-2.5 space-y-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-fg" title={s.dosya}>
                          {s.dosya}
                        </span>
                        <span className="block truncate text-2xs text-muted">{ozet(s)}</span>
                      </span>
                      <span className={cx('ui-chip shrink-0', `ui-chip-${d.ton}`)}>{d.yazi}</span>
                    </div>
                    <div className="grid grid-cols-[1fr_4.5rem_5.5rem] gap-1.5">
                      {secimler(s).ders}
                      {secimler(s).sinif}
                      {secimler(s).hafta}
                    </div>
                    <div className="flex items-center gap-2 text-2xs text-muted min-w-0">
                      <span className="truncate">
                        Gidecek: <span className="text-fg-2">{al.length ? al.map((t) => t.ad).join(', ') : '—'}</span>
                      </span>
                      <button type="button" className="ui-link text-2xs ml-auto shrink-0" onClick={() => kaldir(s.id)}>
                        Çıkar
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden sm:block overflow-x-auto -mx-1 px-1">
              <table className="w-full text-xs table-fixed min-w-[46rem]">
                <colgroup>
                  <col className="w-[26%]" />
                  <col className="w-[16%]" />
                  <col className="w-[9%]" />
                  <col className="w-[13%]" />
                  <col className="w-[17%]" />
                  <col className="w-[13%]" />
                  <col className="w-[6%]" />
                </colgroup>
                <thead>
                  <tr className="text-left text-muted">
                    {['Dosya', 'Ders', 'Sınıf', 'Hafta', 'Gidecek', 'Durum', ''].map((h, i) => (
                      <th key={i} className="font-semibold pb-1.5 pr-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {satirlar.map((s) => {
                    const d = durum(s);
                    const al = alicilar(s.ders, s.duzey);
                    const sec = secimler(s);
                    return (
                      <tr key={s.id} className="align-middle">
                        <td className="py-1.5 pr-2">
                          <span className="block truncate font-medium text-fg" title={s.dosya}>
                            {s.dosya}
                          </span>
                          <span className="block truncate text-2xs text-muted" title={s.plan?.ciktilar.map((c) => c.ad).join(' · ')}>
                            {ozet(s)}
                          </span>
                        </td>
                        <td className="py-1.5 pr-2">{sec.ders}</td>
                        <td className="py-1.5 pr-2">{sec.sinif}</td>
                        <td className="py-1.5 pr-2">{sec.hafta}</td>
                        <td className="py-1.5 pr-2">
                          <span className="block truncate text-fg-2" title={al.map((t) => t.ad).join(', ')}>
                            {al.length ? al.map((t) => t.ad).join(', ') : '—'}
                          </span>
                        </td>
                        <td className="py-1.5 pr-2">
                          <span className={cx('ui-chip max-w-full truncate', `ui-chip-${d.ton}`)} title={d.yazi}>
                            {d.yazi}
                          </span>
                        </td>
                        <td className="py-1.5 text-right">
                          <button type="button" className="ui-link text-2xs" onClick={() => kaldir(s.id)} aria-label={`${s.dosya} satırını çıkar`}>
                            Çıkar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-2xs text-muted">
              Yerine geçer: aynı ders, sınıf ve haftanın planı vardı; gönderince yenisi geçer. Plan değil: dosyada “Ders 1, Ders 2…” bulunamadı (soru seti vb.), gönderilmez.
              Öğretmen yok: Kişiler › Sınıflar ve dersler’de bu derse bu düzeyde öğretmen atanmamış.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
};

export default TopluYukle;
