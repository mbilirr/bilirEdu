import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, FileUp, Plus, Sparkles, Trash2 } from 'lucide-react';
import { cx } from '../ui/kit';
import {
  ROLE_LABELS,
  checkFields,
  decodeOptikFile,
  fieldsLength,
  joinedSubjects,
  newFieldId,
  parseFmt,
  relayoutFields,
  type FieldRole,
  type OptikField,
} from '../../lib/deneme/optik';
import { LGS_SUBJECTS, type ExamSubject } from '../../lib/deneme/lgs';
import { BILGI, sadeAlanlar, sadeModelden, type BilgiKey, type Hucre, type SadeModel } from '../../lib/deneme/optikSade';

// ============================================================================
// Optik format düzenleyici (Aşama 47)
// FMT dosyası yüklenince alanlar otomatik dolar; her alan elle de düzenlenebilir (manuel FMT girişi).
// Aşama 446: SADE FORM — sabit satırlar (Adı, Soyadı, Öğrenci No, Sınıf, Şube, TC, Kitapçık) ve denemenin dersleri;
//   her satırda yalnız "Başlangıç" ve "Adet" (derste adet = denemenin soru sayısı). Boş bırakılan satır okunmaz.
//   TXT yüklüyse her satırın ilk öğrencide neyi okuduğu ANINDA görünür (tam senkron). "Otomatik tanı" TXT'den çözer.
//   Sade forma sığmayan formatlar (aynı derse iki blok, iki şube bloğu…) "Gelişmiş" tabloda açılır.
//   Kök neden düzeltmesi: sayı kutuları boşaltılabilir (eskiden silinince hemen 1 olur, "15" yazılamazdı).
// ============================================================================

const ROLE_ORDER: FieldRole[] = ['number', 'fullname', 'name', 'surname', 'grade', 'section', 'booklet', 'answers', 'tc', 'ignore'];

/** "İlk satırda okunan" hücresi: boş okuma "boş" yazar (gri çubuk yerine) */
const Okunan: React.FC<{ v: string | null; kucuk?: boolean }> = ({ v, kucuk }) =>
  v == null ? (
    kucuk ? null : <span className="text-subtle">—</span>
  ) : !v.trim() ? (
    <span className={cx('text-subtle', kucuk ? 'sm:hidden block text-2xs' : 'text-xs')}>boş</span>
  ) : (
    <code className={cx('font-mono whitespace-pre bg-surface-2 rounded text-fg', kucuk ? 'sm:hidden mt-0.5 inline-block text-2xs px-1' : 'text-xs px-1.5 py-0.5')}>{v}</code>
  );

const bosModel = (subjects: ExamSubject[]): SadeModel => ({
  bilgi: Object.fromEntries(BILGI.map((b) => [b.key, { start: null, width: null }])) as Record<BilgiKey, Hucre>,
  ders: Object.fromEntries(subjects.map((s) => [s.key, null])),
});

/** Sayı kutusu: boşaltılabilir; yazarken metin olarak durur, geçerli sayıyı hemen bildirir (Aşama 446) */
const SayiKutu: React.FC<{
  value: number | null;
  onChange: (v: number | null) => void;
  max?: number;
  disabled?: boolean;
  hatali?: boolean;
  ariaLabel: string;
  id?: string;
}> = ({ value, onChange, max = 999, disabled, hatali, ariaLabel, id }) => {
  const [metin, setMetin] = useState(value == null ? '' : String(value));
  const odak = useRef(false);
  useEffect(() => {
    if (!odak.current) setMetin(value == null ? '' : String(value));
  }, [value]);
  return (
    <input
      id={id}
      className={cx('ui-input h-8 py-1 text-xs tabular-nums w-full', hatali && 'border-danger focus:border-danger')}
      inputMode="numeric"
      autoComplete="off"
      aria-label={ariaLabel}
      aria-invalid={hatali || undefined}
      value={metin}
      disabled={disabled}
      onFocus={() => (odak.current = true)}
      onBlur={() => {
        odak.current = false;
        setMetin(value == null ? '' : String(value));
      }}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '').slice(0, 4);
        setMetin(t);
        if (!t) return onChange(null);
        const n = parseInt(t, 10);
        if (n >= 1) onChange(Math.min(max, n));
      }}
    />
  );
};

export const OptikFormatEditor: React.FC<{
  fields: OptikField[];
  onChange: (fields: OptikField[], fmtText?: string, fileName?: string) => void;
  sequential: boolean;
  onSequentialChange: (v: boolean) => void;
  sampleLine?: string; // TXT'nin ilk satırı: alanların neyi okuduğu önizlenir
  subjects?: ExamSubject[]; // Aşama 271: denemenin dersleri (5-7'de "sos" Sosyal Bilgiler)
  /** Aşama 446: "Otomatik tanı" — yüklenen TXT'den sütunları çözer (yoksa düğme kapalı) */
  onOtomatik?: () => void;
}> = ({ fields, onChange, sequential, onSequentialChange, sampleLine, subjects = LGS_SUBJECTS, onOtomatik }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const errs = checkFields(fields);
  const joined = joinedSubjects(fields); // Aşama 49c: aynı derse ait birden fazla cevap alanı
  const model = useMemo(() => sadeModelden(fields, subjects), [fields, subjects]);
  const [gelismisSecim, setGelismisSecim] = useState(false);
  const gelismis = gelismisSecim || (fields.length > 0 && !model);

  const update = (next: OptikField[]) => onChange(sequential ? relayoutFields(next) : next);
  const patch = (id: string, p: Partial<OptikField>) => update(fields.map((f) => (f.id === id ? { ...f, ...p } : f)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= fields.length) return;
    const next = fields.slice();
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };
  // sade formda her değişiklik başlangıçları olduğu gibi korur (sırayla diz kapalı)
  // TXT yoksa önceki formatın satır boyu korunur (FMT'den gelen son "Kullanılmaz" alanı)
  const hedefUzunluk = sampleLine ? sampleLine.length : fieldsLength(fields);
  // Ekrandaki form yerel taslakta tutulur: yarım satır (yalnız başlangıç yazılmış) alan listesine girmez ama ekranda kalır.
  // Alanlar dışarıdan değişirse (FMT yükle, otomatik tanı, kayıtlı format) taslak alanlardan yeniden kurulur.
  const [taslak, setTaslak] = useState<SadeModel>(() => model || bosModel(subjects));
  const gonderilen = useRef<OptikField[] | null>(null);
  useEffect(() => {
    if (fields === gonderilen.current) return;
    setTaslak(model || bosModel(subjects));
  }, [fields, model, subjects]);
  const sadeYaz = (yeni: SadeModel) => {
    if (sequential) onSequentialChange(false);
    setTaslak(yeni);
    const f = sadeAlanlar(yeni, subjects, hedefUzunluk);
    gonderilen.current = f;
    onChange(f);
  };
  const m = taslak;

  const onFmt = async (file?: File | null) => {
    if (!file) return;
    const text = decodeOptikFile(await file.arrayBuffer());
    const parsed = parseFmt(text);
    onSequentialChange(true);
    onChange(parsed, text, file.name);
  };
  const satirUzunluk = sampleLine ? sampleLine.length : 0;
  const onizle = (start: number | null, width: number | null, tc = false) => {
    if (!sampleLine || !start || !width) return null;
    if (tc) return '•••';
    return sampleLine.substr(start - 1, width);
  };
  const tasiyor = (start: number | null, width: number | null) => !!satirUzunluk && !!start && !!width && start + width - 1 > satirUzunluk;
  // sade formdaki çakışmalar (iki satır aynı karakterleri okuyorsa)
  const cakismalar = useMemo(() => {
    if (gelismis) return [] as string[];
    const l = [
      ...BILGI.map((b) => ({ ad: b.ad, s: m.bilgi[b.key].start, w: m.bilgi[b.key].width })),
      ...subjects.map((s) => ({ ad: s.name, s: m.ders[s.key], w: s.count })),
    ].filter((x): x is { ad: string; s: number; w: number } => !!x.s && !!x.w);
    const out: string[] = [];
    for (let i = 0; i < l.length; i++)
      for (let j = i + 1; j < l.length; j++) if (l[i].s <= l[j].s + l[j].w - 1 && l[j].s <= l[i].s + l[i].w - 1) out.push(`${l[i].ad} ile ${l[j].ad} aynı karakterleri okuyor.`);
    return out;
  }, [gelismis, m, subjects]);

  const ust = (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 justify-center" onClick={() => fileRef.current?.click()}>
        <FileUp /> FMT yükle
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".fmt,.FMT,.txt"
        className="hidden"
        onChange={(e) => {
          void onFmt(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-32 justify-center"
        disabled={!onOtomatik}
        title={onOtomatik ? 'Yüklenen TXT’den sütunları çözer' : 'Önce aşağıdan TXT yükleyin'}
        onClick={() => onOtomatik?.()}
      >
        <Sparkles /> Otomatik tanı
      </button>
      <span className="ml-auto flex flex-wrap items-center gap-2">
        {satirUzunluk > 0 && (
          <span className={cx('ui-chip', fieldsLength(fields) > satirUzunluk ? 'ui-chip-danger' : 'ui-chip-neutral')}>
            Format {fieldsLength(fields)} · TXT {satirUzunluk} karakter
          </span>
        )}
        <button type="button" className="ui-link text-xs" onClick={() => setGelismisSecim((x) => !x)} disabled={fields.length > 0 && !model}>
          {gelismis ? 'Sade görünüm' : 'Gelişmiş'}
        </button>
      </span>
    </div>
  );

  return (
    <div className="space-y-3" id="deneme-format-editor">
      {ust}
      {fields.length > 0 && !model && (
        <p className="text-xs text-muted">Bu format sade forma sığmıyor (aynı derse birden çok blok ya da birden çok şube alanı var); gelişmiş tabloda düzenleyin.</p>
      )}

      {!gelismis ? (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden" id="deneme-format-sade">
          <table className="w-full table-fixed text-left text-xs text-fg-2">
            <colgroup>
              <col />
              <col className="w-24 sm:w-28" />
              <col className="w-20 sm:w-28" />
              {sampleLine !== undefined && <col className="hidden sm:table-column" />}
            </colgroup>
            <thead className="bg-surface-2/60 text-muted border-b border-line">
              <tr>
                <th className="px-3 py-2 font-semibold">Açıklama</th>
                <th className="px-2 py-2 font-semibold">Başlangıç</th>
                <th className="px-2 py-2 font-semibold">Adet</th>
                {sampleLine !== undefined && <th className="px-3 py-2 font-semibold hidden sm:table-cell">İlk satırda okunan</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {BILGI.map((b) => {
                const h = m.bilgi[b.key];
                const on = onizle(h.start, h.width, b.key === 'tc');
                const yarim = !!h.start !== !!h.width; // biri girilmiş, öteki boş → satır okunmaz
                const tas = tasiyor(h.start, h.width);
                const adSoyad = b.key === 'name' && !(m.bilgi.surname.start && m.bilgi.surname.width);
                return (
                  <tr key={b.key} data-satir={b.key}>
                    <td className="px-3 py-1.5">
                      <span className="block font-semibold text-fg">{adSoyad && h.start ? 'Adı Soyadı' : b.ad}</span>
                      {b.ipucu && <span className="block text-2xs text-muted">{b.ipucu}</span>}
                      {on != null && <Okunan v={on} kucuk />}
                    </td>
                    <td className="px-2 py-1.5">
                      <SayiKutu ariaLabel={`${b.ad} başlangıç`} id={`fmt-${b.key}-bas`} value={h.start} hatali={tas || (yarim && !h.start)} onChange={(v) => sadeYaz({ ...m, bilgi: { ...m.bilgi, [b.key]: { ...h, start: v } } })} />
                    </td>
                    <td className="px-2 py-1.5">
                      <SayiKutu ariaLabel={`${b.ad} adet`} id={`fmt-${b.key}-adet`} value={h.width} max={60} hatali={tas || (yarim && !h.width)} onChange={(v) => sadeYaz({ ...m, bilgi: { ...m.bilgi, [b.key]: { ...h, width: v } } })} />
                    </td>
                    {sampleLine !== undefined && (
                      <td className="px-3 py-1.5 hidden sm:table-cell">
                        <Okunan v={on} />
                      </td>
                    )}
                  </tr>
                );
              })}
              <tr className="bg-surface-2/60 text-muted">
                <th className="px-3 py-2 font-semibold text-left">Ders</th>
                <th className="px-2 py-2 font-semibold text-left">Başlangıç</th>
                <th className="px-2 py-2 font-semibold text-left">Adet</th>
                {sampleLine !== undefined && <th className="px-3 py-2 font-semibold text-left hidden sm:table-cell">İlk satırdaki cevaplar</th>}
              </tr>
              {subjects.map((s) => {
                const st = m.ders[s.key];
                const on = onizle(st, s.count);
                const tas = tasiyor(st, s.count);
                return (
                  <tr key={s.key} data-ders={s.key}>
                    <td className="px-3 py-1.5">
                      <span className="block font-semibold text-fg">{s.name}</span>
                      {on != null && <Okunan v={on} kucuk />}
                    </td>
                    <td className="px-2 py-1.5">
                      <SayiKutu ariaLabel={`${s.name} başlangıç`} id={`fmt-ders-${s.key}`} value={st} hatali={tas} onChange={(v) => sadeYaz({ ...m, ders: { ...m.ders, [s.key]: v } })} />
                    </td>
                    <td className="px-2 py-1.5 tabular-nums text-fg-2">{s.count} soru</td>
                    {sampleLine !== undefined && (
                      <td className="px-3 py-1.5 hidden sm:table-cell">
                        <Okunan v={on} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="px-3 py-2 text-2xs text-muted border-t border-line">
            Başlangıç: TXT satırında alanın başladığı karakter (1’den sayılır). Okunmayan satırı boş bırakın. Ders adedi denemenin soru sayısıdır.
          </p>
        </div>
      ) : fields.length === 0 ? (
        <p className="text-sm text-muted">Henüz alan yok. FMT yükleyin, “Otomatik tanı” deyin ya da “Alan ekle” ile girin.</p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 justify-center"
              onClick={() => update([...fields, { id: newFieldId(), label: 'Yeni alan', role: 'ignore', start: fieldsLength(fields) + 1, width: 1 }])}
            >
              <Plus /> Alan ekle
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg-2 cursor-pointer">
              <input
                type="checkbox"
                checked={sequential}
                onChange={(e) => {
                  onSequentialChange(e.target.checked);
                  if (e.target.checked) onChange(relayoutFields(fields));
                }}
              />
              Alanları sırayla diz (FMT kuralı)
            </label>
          </div>
          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-fg-2">
                <thead className="bg-surface-2/60 text-muted border-b border-line">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Etiket</th>
                    <th className="px-3 py-2.5 font-semibold">Anlamı</th>
                    <th className="px-3 py-2.5 font-semibold">Ders</th>
                    <th className="px-3 py-2.5 font-semibold w-20">Başlangıç</th>
                    <th className="px-3 py-2.5 font-semibold w-20">Genişlik</th>
                    {sampleLine !== undefined && <th className="px-3 py-2.5 font-semibold">İlk satırda okunan</th>}
                    <th className="px-3 py-2.5 font-semibold text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {fields.map((f, i) => (
                    <tr key={f.id} className="hover:bg-surface-2/30">
                      <td className="px-3 py-1.5">
                        <input className="ui-input h-8 py-1 text-xs min-w-28" value={f.label} maxLength={40} onChange={(e) => patch(f.id, { label: e.target.value })} />
                      </td>
                      <td className="px-3 py-1.5">
                        <select className="ui-input h-8 py-1 text-xs" value={f.role} onChange={(e) => patch(f.id, { role: e.target.value as FieldRole })}>
                          {ROLE_ORDER.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-1.5">
                        {f.role === 'answers' ? (
                          <select className="ui-input h-8 py-1 text-xs" value={f.subject || ''} onChange={(e) => patch(f.id, { subject: e.target.value || undefined })}>
                            <option value="">Seçiniz</option>
                            {subjects.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-subtle">—</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 w-20">
                        <SayiKutu ariaLabel={`${f.label} başlangıç`} value={f.start} disabled={sequential} onChange={(v) => v != null && patch(f.id, { start: v })} />
                      </td>
                      <td className="px-3 py-1.5 w-20">
                        <SayiKutu ariaLabel={`${f.label} genişlik`} value={f.width} max={200} onChange={(v) => v != null && patch(f.id, { width: v })} />
                      </td>
                      {sampleLine !== undefined && (
                        <td className="px-3 py-1.5">
                          <code className="font-mono text-xs whitespace-pre bg-surface-2 rounded px-1.5 py-0.5 text-fg">{onizle(f.start, f.width, f.role === 'tc') || ' '}</code>
                        </td>
                      )}
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon" aria-label="Yukarı taşı" onClick={() => move(i, -1)} disabled={i === 0}>
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon" aria-label="Aşağı taşı" onClick={() => move(i, 1)} disabled={i === fields.length - 1}>
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon hover:text-danger-fg" aria-label="Alanı sil" onClick={() => update(fields.filter((x) => x.id !== f.id))}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {(cakismalar.length > 0 || (fields.length > 0 && errs.length > 0)) && (
        <ul className="text-xs font-semibold text-warning-fg bg-warning-soft rounded-xl px-3 py-2 space-y-0.5" id="deneme-format-uyari">
          {[...cakismalar, ...errs].map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      )}
      {gelismis && joined.length > 0 && (
        <ul className="text-xs text-info-fg bg-info-soft rounded-xl px-3 py-2 space-y-0.5">
          {joined.map((j) => (
            <li key={j.subject}>
              • {subjects.find((s) => s.key === j.subject)?.name || j.subject}: {j.widths.length} cevap alanı sırayla birleştirilir ({j.widths.join(' + ')} ={' '}
              {j.widths.reduce((a, b) => a + b, 0)} soru). Alanlardan biri başka sınıf düzeyine aitse "Kullanılmaz" seçin.
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
