// ============================================================================
// Aşama 753: SINAV TANIMI — kurum sınavı ya da İOKBS takibi (ortak Modal, sm).
//  Kural kontrolü form doldukça canlı görünür; uyarı kaydı engellemez (sunucu yalnız biçimi denetler).
// ============================================================================
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Plus, X } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { FieldLabel, FormSection, SelectBox, chipCls, inputCls } from '../FormParts';
import { basariBildir } from '../../../lib/bildirim';
import { dilimSorunu, kuralKontrol } from '../../../lib/bursluluk/kurallar';
import {
  DUZEYLER,
  ESITLIK_AD,
  YONTEM_AD,
  bosSinav,
  type BursDilim,
  type BursEsitlik,
  type BursPuanYontemi,
  type BursSinav,
  type BursSinavTur,
  type IokbsTarihler,
} from '../../../lib/bursluluk/tipler';
import { bursSinavKaydet } from '../../../services/burslulukService';

type Form = ReturnType<typeof bosSinav> & { id?: string };

const IOKBS_ALAN: Array<{ k: keyof IokbsTarihler; ad: string }> = [
  { k: 'basvuru_bas', ad: 'Başvuru başlangıcı' },
  { k: 'basvuru_bit', ad: 'Başvuru bitişi' },
  { k: 'okul_onay', ad: 'Okul komisyonu onayı' },
  { k: 'sinav', ad: 'Sınav günü' },
  { k: 'sonuc', ad: 'Sonuç' },
];

export const SinavPenceresi: React.FC<{ sinav: BursSinav | null; tur: BursSinavTur; onClose: () => void; onKaydedildi: () => void }> = ({
  sinav,
  tur,
  onClose,
  onKaydedildi,
}) => {
  const [f, setF] = useState<Form>(() => {
    if (!sinav) return { ...bosSinav(tur), ad: tur === 'iokbs' ? `İOKBS ${new Date().getFullYear() + (new Date().getMonth() > 7 ? 1 : 0)}` : '' };
    const { sayi: _s, created_at: _c, updated_at: _u, ...geri } = sinav;
    return { ...geri, saat: sinav.saat ? sinav.saat.slice(0, 5) : null, dilimler: sinav.dilimler || [], iokbs: sinav.iokbs || {} };
  });
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const kurum = f.tur === 'kurum';
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const setDilim = (i: number, p: Partial<BursDilim>) => set('dilimler', f.dilimler.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const kurallar = useMemo(() => (kurum ? kuralKontrol({ ...f, sayi: sinav?.sayi ?? undefined } as Parameters<typeof kuralKontrol>[0]) : []), [f, kurum, sinav]);

  const kaydet = async () => {
    if (f.ad.trim().length < 2) return setHata('Sınavın adını yazın.');
    if (kurum && !f.duzeyler.length) return setHata('En az bir sınıf düzeyi seçin.');
    const ds = kurum ? dilimSorunu(f.dilimler) : null;
    if (ds) return setHata(ds);
    setMesgul(true);
    setHata(null);
    try {
      await bursSinavKaydet({ ...f, ad: f.ad.trim(), dilimler: [...f.dilimler].sort((a, b) => a.bas - b.bas) });
      basariBildir(sinav ? 'Sınav güncellendi' : 'Sınav eklendi');
      onKaydedildi();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Sınav kaydedilemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title={sinav ? 'Sınavı düzenle' : kurum ? 'Yeni bursluluk sınavı' : 'İOKBS takibi'}
      description={kurum ? 'Kurumun kendi bursluluk sınavı' : 'MEB bursluluk sınavı: tarihleri izlemek için'}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void kaydet()} disabled={mesgul} aria-busy={mesgul}>
            {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <FormSection title="Sınav">
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <div>
              <FieldLabel htmlFor="bs-ad">Ad</FieldLabel>
              <input id="bs-ad" className={inputCls} value={f.ad} maxLength={120} onChange={(e) => set('ad', e.target.value)} placeholder="Bursluluk Sınavı 2027" />
            </div>
            <div>
              <FieldLabel htmlFor="bs-yil">Eğitim yılı</FieldLabel>
              <input id="bs-yil" className={inputCls} value={f.yil} maxLength={9} onChange={(e) => set('yil', e.target.value)} />
            </div>
          </div>
          {kurum && (
            <>
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
                <div>
                  <FieldLabel htmlFor="bs-tarih">Tarih</FieldLabel>
                  <input id="bs-tarih" type="date" className={inputCls} value={f.tarih || ''} onChange={(e) => set('tarih', e.target.value || null)} />
                </div>
                <div>
                  <FieldLabel htmlFor="bs-saat">Saat</FieldLabel>
                  <input id="bs-saat" type="time" className={inputCls} value={f.saat || ''} onChange={(e) => set('saat', e.target.value || null)} />
                </div>
                <div>
                  <FieldLabel htmlFor="bs-sure">Süre (dk)</FieldLabel>
                  <input
                    id="bs-sure"
                    type="number"
                    inputMode="numeric"
                    min={10}
                    max={300}
                    className={inputCls}
                    value={f.sure_dk ?? ''}
                    onChange={(e) => set('sure_dk', e.target.value ? Number(e.target.value) : null)}
                  />
                </div>
              </div>
              <div>
                <FieldLabel htmlFor="bs-bina" optional>
                  Bina / adres
                </FieldLabel>
                <input id="bs-bina" className={inputCls} value={f.bina} maxLength={160} onChange={(e) => set('bina', e.target.value)} placeholder="Belgede yazacak sınav yeri" />
              </div>
              <div>
                <FieldLabel>Sınıf düzeyleri</FieldLabel>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sınıf düzeyleri">
                  {DUZEYLER.map((d) => {
                    const on = f.duzeyler.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        className={chipCls(on)}
                        onClick={() => set('duzeyler', on ? f.duzeyler.filter((x) => x !== d) : [...f.duzeyler, d].sort((a, b) => a - b))}
                      >
                        {d}. sınıf
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </FormSection>

        {kurum ? (
          <>
            <FormSection title="Valilik izni" hint="MEB yazısı: sınav valilik izniyle yapılır">
              <div className="grid gap-3 grid-cols-2">
                <div>
                  <FieldLabel htmlFor="bs-vt">İzin tarihi</FieldLabel>
                  <input id="bs-vt" type="date" className={inputCls} value={f.valilik_tarih || ''} onChange={(e) => set('valilik_tarih', e.target.value || null)} />
                </div>
                <div>
                  <FieldLabel htmlFor="bs-vs">Sayı</FieldLabel>
                  <input id="bs-vs" className={inputCls} value={f.valilik_sayi} maxLength={60} onChange={(e) => set('valilik_sayi', e.target.value)} placeholder="E-…" />
                </div>
              </div>
            </FormSection>

            <FormSection title="Puanlama">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="bs-py">Puan</FieldLabel>
                  <SelectBox id="bs-py" value={f.puan_yontemi} onChange={(e) => set('puan_yontemi', e.target.value as BursPuanYontemi)}>
                    {Object.entries(YONTEM_AD).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </SelectBox>
                </div>
                <div>
                  <FieldLabel htmlFor="bs-es">Eşit puanda</FieldLabel>
                  <SelectBox id="bs-es" value={f.esitlik} onChange={(e) => set('esitlik', e.target.value as BursEsitlik)}>
                    {Object.entries(ESITLIK_AD).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </SelectBox>
                </div>
              </div>
            </FormSection>

            <FormSection title="Burs dilimleri" hint="Her düzey kendi içinde sıralanır">
              <div className="space-y-2">
                {f.dilimler.map((d, i) => (
                  <div key={i} className="rounded-xl bg-surface-2 p-2.5 space-y-2">
                    <div className="flex items-end gap-2">
                      <div className="w-16">
                        <FieldLabel htmlFor={`bd-b${i}`}>Sıra</FieldLabel>
                        <input id={`bd-b${i}`} type="number" min={1} inputMode="numeric" className={inputCls} value={d.bas} onChange={(e) => setDilim(i, { bas: Number(e.target.value) })} />
                      </div>
                      <div className="w-16">
                        <FieldLabel htmlFor={`bd-e${i}`}>–</FieldLabel>
                        <input id={`bd-e${i}`} type="number" min={1} inputMode="numeric" className={inputCls} value={d.bit} onChange={(e) => setDilim(i, { bit: Number(e.target.value) })} />
                      </div>
                      <div className="w-20">
                        <FieldLabel htmlFor={`bd-o${i}`}>Oran %</FieldLabel>
                        <input id={`bd-o${i}`} type="number" min={1} max={100} inputMode="numeric" className={inputCls} value={d.oran} onChange={(e) => setDilim(i, { oran: Number(e.target.value) })} />
                      </div>
                      <button
                        type="button"
                        className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm ml-auto"
                        aria-label={`${i + 1}. dilimi sil`}
                        onClick={() => set('dilimler', f.dilimler.filter((_, j) => j !== i))}
                      >
                        <X className="w-4 h-4" aria-hidden />
                      </button>
                    </div>
                    <div className="grid gap-2 grid-cols-2">
                      <input className={inputCls} aria-label="Kapsam" value={d.kapsam} maxLength={80} onChange={(e) => setDilim(i, { kapsam: e.target.value })} placeholder="Kapsam: öğrenim ücreti" />
                      <input className={inputCls} aria-label="Süre" value={d.sure} maxLength={40} onChange={(e) => setDilim(i, { sure: e.target.value })} placeholder="Süre: 1 eğitim yılı" />
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs"
                  disabled={f.dilimler.length >= 10}
                  onClick={() => {
                    const son = f.dilimler.reduce((m, d) => Math.max(m, d.bit), 0);
                    set('dilimler', [...f.dilimler, { bas: son + 1, bit: son + 1, oran: 50, kapsam: 'Öğrenim ücreti', sure: '1 eğitim yılı' }]);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden /> Dilim ekle
                </button>
              </div>
            </FormSection>

            <FormSection title="Belgedeki kurallar" hint="Her satır bir madde">
              <textarea className={cx(inputCls, 'min-h-28')} aria-label="Sınav kuralları" value={f.kurallar} maxLength={1200} onChange={(e) => set('kurallar', e.target.value)} />
            </FormSection>

            {kurallar.length > 0 && (
              <ul className="space-y-1" aria-label="Kural kontrolü">
                {kurallar.map((k) => (
                  <li key={k.metin} className={cx('flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs', k.tur === 'tamam' ? 'bg-success-soft text-success-fg' : 'bg-warning-soft text-warning-fg')}>
                    {k.tur === 'tamam' ? <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden /> : <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />}
                    <span>{k.metin}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <FormSection title="Takvim" hint="Tarihler her yıl MEB kılavuzunda açıklanır">
            <div className="grid gap-3 grid-cols-2">
              {IOKBS_ALAN.map((a) => (
                <div key={a.k}>
                  <FieldLabel htmlFor={`bi-${a.k}`} optional>
                    {a.ad}
                  </FieldLabel>
                  <input
                    id={`bi-${a.k}`}
                    type="date"
                    className={inputCls}
                    value={f.iokbs[a.k] || ''}
                    onChange={(e) => set('iokbs', { ...f.iokbs, [a.k]: e.target.value || undefined })}
                  />
                </div>
              ))}
            </div>
          </FormSection>
        )}
        {hata && (
          <p role="alert" className="text-xs font-semibold text-danger-fg">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};
