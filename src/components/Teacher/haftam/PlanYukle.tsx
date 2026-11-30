// ============================================================================
// Aşama 430: Haftam › KENDİ PLANIM — öğretmen yalnız kendi dersine ve girdiği sınıf düzeyine plan yükler; yalnız kendisi
// görür (veritabanı da denetler). Ders, düzey ve hafta dosyadan bulunur; değiştirilebilir.
// ============================================================================
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Upload } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { basariBildir } from '../../../lib/bildirim';
import { dersAnahtari, planOzeti, tarihAraligiYazi } from '../../../lib/dersPlani/hafta';
import { haftamKendiPlanim, type HaftamBenim } from '../../../services/haftamService';
import { haftaCoz, haftaDegeri, haftaTarihleri, planDosyasiOku, type OkunanPlan } from './planOku';
import { BTN, Not } from './parcalar';

export const PlanYukle: React.FC<{ benim: HaftamBenim; onClose: () => void; onKaydedildi: () => void }> = ({ benim, onClose, onKaydedildi }) => {
  const dersler = useMemo(() => {
    const m = new Map<string, { ders: string; duzeyler: number[] }>();
    for (const d of benim.dersler) {
      const x = m.get(d.anahtar) || { ders: d.ders, duzeyler: [] };
      if (!x.duzeyler.includes(d.duzey)) x.duzeyler.push(d.duzey);
      m.set(d.anahtar, x);
    }
    return [...m.entries()].map(([anahtar, v]) => ({ anahtar, ...v, duzeyler: v.duzeyler.sort((a, b) => a - b) }));
  }, [benim]);
  const [ok, setOk] = useState<OkunanPlan | null>(null);
  const [okunuyor, setOkunuyor] = useState(false);
  const [ders, setDers] = useState('');
  const [duzey, setDuzey] = useState<number | null>(null);
  const [hafta, setHafta] = useState('');
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState('');

  const oku = async (f: File) => {
    setHata('');
    setOkunuyor(true);
    const o = await planDosyasiOku(f);
    setOk(o);
    setOkunuyor(false);
    const bulunan = dersler.find((d) => d.anahtar === dersAnahtari(o.ders)) || (dersler.length === 1 ? dersler[0] : null);
    setDers(bulunan?.anahtar || '');
    setDuzey(bulunan && o.duzey != null && bulunan.duzeyler.includes(o.duzey) ? o.duzey : bulunan?.duzeyler.length === 1 ? bulunan.duzeyler[0] : null);
    setHafta(haftaDegeri(o.hafta));
  };
  const secili = dersler.find((d) => d.anahtar === ders);
  const baskaBrans = !!ok?.ders && !dersler.some((d) => d.anahtar === dersAnahtari(ok.ders));
  const tarih = haftaTarihleri(benim.yil_bas, haftaCoz(hafta));
  const hazir = !!ok?.plan && !ok.hata && !!secili && duzey != null && !!tarih && !baskaBrans;
  const kaydet = async () => {
    if (!hazir || !ok?.plan || !secili || duzey == null || !tarih) return;
    setKaydediliyor(true);
    setHata('');
    try {
      const r = await haftamKendiPlanim({ ders: secili.ders, sinif_duzeyi: duzey, hafta_bas: tarih.bas, hafta_bit: tarih.bit, dosya_adi: ok.dosya, ozet: planOzeti(ok.plan), plan: ok.plan });
      basariBildir(r.degisti ? 'Planınız güncellendi' : 'Planınız eklendi', `${secili.ders} ${duzey}. sınıf · ${tarihAraligiYazi(tarih.bas, tarih.bit)}`);
      onKaydedildi();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Plan kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };
  const r = ok?.plan?.rapor;

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={Upload}
      title="Kendi planımı yükle"
      description="Yalnız siz görürsünüz; idarenin aynı haftaya gönderdiği plan da varsa ikisi birden görünür"
      id="haftam-kendi-plan"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={onClose}>
            Vazgeç
          </button>
          <button type="button" className={cx(BTN, 'ui-btn-primary w-28')} disabled={!hazir || kaydediliyor} onClick={() => void kaydet()}>
            {kaydediliyor ? 'Kaydediliyor…' : 'Planı ekle'}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <label className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong bg-surface-2/50 px-4 py-5 text-center cursor-pointer hover:bg-surface-2 hover:border-brand/50 transition-colors">
          <Upload className="w-5 h-5 text-muted" />
          <span className="text-sm font-semibold text-fg">{okunuyor ? 'Okunuyor…' : ok?.dosya || 'Word dosyası seçin'}</span>
          <span className="text-2xs text-muted">Kalıp sabit değil: ders, dakika, öğretmen/öğrenci, öneri ve bağlantı satırları kendiliğinden tanınır</span>
          <input type="file" accept=".docx" className="sr-only" onChange={(e) => e.target.files?.[0] && void oku(e.target.files[0])} />
        </label>
        {ok?.hata && <p className="text-xs text-danger-fg">{ok.hata}</p>}
        {ok?.plan && r && !ok.hata && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  [r.ders, 'ders'],
                  [r.adim, 'adım'],
                  [r.oneri, 'öneri'],
                  [r.kaynak, 'bağlantı'],
                  [ok.plan.ciktilar.length, 'öğrenme çıktısı'],
                  [r.taninmayan, 'ayrı not'],
                ] as Array<[number, string]>
              ).map(([n, e]) => (
                <div key={e} className="rounded-lg bg-surface-2 px-2.5 py-1.5">
                  <div className="text-sm font-semibold tabular-nums text-fg">{n}</div>
                  <div className="text-2xs text-muted">{e}</div>
                </div>
              ))}
            </div>
            {baskaBrans && (
              <Not ton="danger" Icon={AlertTriangle} ad="Başka branş">
                Plan {ok.ders} dersine ait görünüyor; yalnız kendi dersinize plan yükleyebilirsiniz.
              </Not>
            )}
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1 col-span-3 sm:col-span-1">
                <span className="ui-eyebrow">Ders</span>
                <select className="ui-field h-8 w-full text-xs" value={ders} onChange={(e) => { setDers(e.target.value); setDuzey(null); }}>
                  <option value="">Seçiniz</option>
                  {dersler.map((d) => (
                    <option key={d.anahtar} value={d.anahtar}>
                      {d.ders}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="ui-eyebrow">Sınıf</span>
                <select className="ui-field h-8 w-full text-xs" value={duzey ?? ''} onChange={(e) => setDuzey(e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Seçiniz</option>
                  {(secili?.duzeyler || []).map((n) => (
                    <option key={n} value={n}>
                      {n}. sınıf
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 col-span-2 sm:col-span-1">
                <span className="ui-eyebrow">Hafta</span>
                <select className="ui-field h-8 w-full text-xs" value={hafta} onChange={(e) => setHafta(e.target.value)}>
                  <option value="">Seçiniz</option>
                  {ok.hafta.length > 1 && <option value={haftaDegeri(ok.hafta)}>{ok.hafta.join('.–')}. hafta</option>}
                  {Array.from({ length: 40 }, (_, i) => i + 1).map((h) => {
                    const t = haftaTarihleri(benim.yil_bas, [h])!;
                    return (
                      <option key={h} value={String(h)}>
                        {h}. hafta · {tarihAraligiYazi(t.bas, t.bit)}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>
            <p className="text-2xs text-muted">{tarih ? `Plan ${tarihAraligiYazi(tarih.bas, tarih.bit)} haftasına yerleşir.` : 'Hafta bulunamadı: lütfen seçin.'}</p>
            {r.uyarilar.slice(0, 3).map((u) => (
              <Not key={u} ton="warning" Icon={AlertTriangle} ad="Dikkat">
                {u}
              </Not>
            ))}
          </>
        )}
        {hata && <p className="text-xs text-danger-fg">{hata}</p>}
      </div>
    </Modal>
  );
};

export default PlanYukle;
