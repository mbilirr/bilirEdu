// ============================================================================
// Aşama 758: PUAN GİRİŞİ — Excel (aday no, doğru, yanlış, boş, açık uçlu) ya da optik TXT (format + cevap anahtarı).
//  Ortak Modal, sm. Önizleme: sorunlu satırlar ayrı; sunucu her satırı yeniden denetler, reddi satır numarasıyla döner.
//  Optik formatları Deneme bölümünden YALNIZ OKUNUR (hazır formatlar + kurumun formatları); Deneme'ye yazılmaz.
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, FileSpreadsheet, FileText, Info } from 'lucide-react';
import { Modal, Segmented } from '../../ui/kit';
import { FieldLabel, SelectBox, inputCls } from '../FormParts';
import { basariBildir, bilgiBildir } from '../../../lib/bildirim';
import { excelSayfalariniOku, sheetSource } from '../../../lib/importNormalize';
import { decodeOptikFile, parseTxt, type OptikField } from '../../../lib/deneme/optik';
import { PUAN_SUTUNLARI, anahtarTemizle, excelPuanSatirlari, optikSatirlari, puanHesapla, sunucuSatiri, type PuanSatiri } from '../../../lib/bursluluk/puan';
import type { BursSinav, BursSonucSatiri } from '../../../lib/bursluluk/tipler';
import { bursPuanKaydet } from '../../../services/burslulukService';

type Yol = 'excel' | 'optik';
interface Format {
  id: string;
  name: string;
  fields: OptikField[];
}

export const PuanPenceresi: React.FC<{ sinav: BursSinav; adaylar: BursSonucSatiri[]; onClose: () => void; onBitti: () => void }> = ({ sinav, adaylar, onClose, onBitti }) => {
  const dosya = useRef<HTMLInputElement>(null);
  const [yol, setYol] = useState<Yol>('excel');
  const [ad, setAd] = useState('');
  const [satirlar, setSatirlar] = useState<PuanSatiri[] | null>(null);
  const [formatlar, setFormatlar] = useState<Format[] | null>(null);
  const [formatId, setFormatId] = useState('');
  const [anahtar, setAnahtar] = useState<Record<number, string>>({});
  const [txt, setTxt] = useState<{ ad: string; metin: string } | null>(null);
  const [uyari, setUyari] = useState<string[]>([]);
  const [hata, setHata] = useState<string | null>(null);
  const [sunucuHata, setSunucuHata] = useState<Array<{ satir: number; aday_no: string; hata: string }>>([]);
  const [mesgul, setMesgul] = useState(false);
  const adayDuzey = useMemo(() => new Map(adaylar.filter((a) => !a.anonim).map((a) => [a.aday_no, a.duzey])), [adaylar]);
  const iyi = (satirlar || []).filter((s) => !s.sorun);
  const kotu = (satirlar || []).filter((s) => s.sorun);

  // Optik formatları yalnız optik seçilince iner (Deneme servisi okunur, değiştirilmez)
  useEffect(() => {
    if (yol !== 'optik' || formatlar) return;
    void Promise.all([import('../../../lib/deneme/hazirFormatlar'), import('../../../services/denemeService')]).then(async ([h, d]) => {
      const kendi = await d.listFormats().catch(() => []);
      const l = [...kendi, ...h.HAZIR_FORMATLAR].map((f) => ({ id: f.id, name: f.name, fields: f.fields }));
      setFormatlar(l);
      setFormatId((x) => x || l[0]?.id || '');
    });
  }, [yol, formatlar]);

  // Optik: dosya, format ya da anahtar değişince yeniden puanlanır
  useEffect(() => {
    if (yol !== 'optik' || !txt) return;
    const f = (formatlar || []).find((x) => x.id === formatId);
    if (!f) return;
    if (!f.fields.some((x) => x.role === 'number')) {
      setSatirlar(null);
      setHata('Seçilen formatta numara alanı yok. Aday no optikteki numara alanından okunur.');
      return;
    }
    const r = parseTxt(txt.metin, f.fields, txt.ad);
    if (r.errors.length) {
      setSatirlar(null);
      setHata(r.errors[0]);
      return;
    }
    setHata(null);
    setUyari(r.warnings);
    const temiz: Record<number, string> = {};
    for (const d of sinav.duzeyler) temiz[d] = anahtarTemizle(anahtar[d] || '');
    setSatirlar(optikSatirlari(r.rows, adayDuzey, temiz));
  }, [yol, txt, formatId, formatlar, anahtar, sinav.duzeyler, adayDuzey]);

  const degis = (y: Yol) => {
    setYol(y);
    setSatirlar(null);
    setAd('');
    setTxt(null);
    setHata(null);
    setUyari([]);
  };

  const oku = async (f: File) => {
    setAd(f.name);
    setHata(null);
    setSunucuHata([]);
    try {
      const buf = await f.arrayBuffer();
      if (yol === 'optik') {
        setTxt({ ad: f.name, metin: decodeOptikFile(buf) });
        return;
      }
      const src = sheetSource(buf, 'array');
      const wb = XLSX.read(src.data, { type: src.type });
      const { headers, rows } = excelSayfalariniOku(wb, XLSX.utils, PUAN_SUTUNLARI);
      const l = excelPuanSatirlari(headers, rows, adayDuzey);
      if (!l.length) throw new Error('Dosyada puan satırı bulunamadı. Başlık satırında "Aday no" ve "Doğru" olmalı.');
      setSatirlar(l);
    } catch (e) {
      setSatirlar(null);
      setHata(e instanceof Error && e.message.startsWith('Dosyada') ? e.message : 'Dosya okunamadı.');
    }
  };

  const sablon = () => {
    const satir = adaylar.filter((a) => !a.anonim).map((a) => [a.aday_no, a.ad_soyad, `${a.duzey}`, '', '', '', '']);
    const ws = XLSX.utils.aoa_to_sheet([['Aday No', 'Ad Soyad', 'Sınıf', 'Doğru', 'Yanlış', 'Boş', 'Açık Uçlu'], ...satir]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Puanlar');
    XLSX.writeFile(wb, 'Bursluluk_Puan_Sablonu.xlsx');
  };

  const kaydet = async () => {
    setMesgul(true);
    setHata(null);
    try {
      const r = await bursPuanKaydet(sinav.id, iyi.map(sunucuSatiri));
      if (r.hatalar.length) {
        setSunucuHata(r.hatalar); // ekranda aday no ile gösterilir
        bilgiBildir(`${r.kaydedilen} adayın puanı kaydedildi`, `${r.hatalar.length} satır kaydedilmedi; sebepleri pencerede.`);
        setSatirlar(null);
        setMesgul(false);
        return;
      }
      basariBildir(`${r.kaydedilen} adayın puanı kaydedildi`, 'Sıralamayı yenilemek için "Sırala"ya basın.');
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Puanlar kaydedilemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : sunucuHata.length ? onBitti : onClose}
      size="sm"
      title="Puan yükle"
      description={sinav.ad}
      footer={
        sunucuHata.length ? (
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={onBitti}>
            Tamam
          </button>
        ) : (
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
              Vazgeç
            </button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void kaydet()} disabled={mesgul || !iyi.length} aria-busy={mesgul}>
              {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </>
        )
      }
    >
      <div className="space-y-3">
        {sunucuHata.length > 0 ? (
          <>
            <p className="text-xs text-fg-2">Aşağıdaki satırlar kaydedilmedi. Sonucu veliye gönderilmiş adayın puanı değişmez (önce sonucu geri çekin).</p>
            <ul className="max-h-64 overflow-y-auto divide-y divide-line rounded-xl border border-line text-xs">
              {sunucuHata.map((h, i) => (
                <li key={i} className="flex gap-3 px-3 py-1.5">
                  <span className="tabular-nums text-muted w-16 shrink-0">{h.aday_no || '—'}</span>
                  <span className="text-danger-fg">{h.hata}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <Segmented<Yol>
              size="sm"
              value={yol}
              onChange={degis}
              items={[
                { value: 'excel', label: 'Excel' },
                { value: 'optik', label: 'Optik TXT' },
              ]}
            />
            {yol === 'optik' && (
              <div className="space-y-3">
                <div>
                  <FieldLabel htmlFor="pp-fmt">Optik formatı</FieldLabel>
                  <SelectBox id="pp-fmt" value={formatId} onChange={(e) => setFormatId(e.target.value)} disabled={!formatlar}>
                    {!formatlar && <option value="">Formatlar yükleniyor…</option>}
                    {(formatlar || []).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </SelectBox>
                </div>
                {sinav.duzeyler.map((d) => (
                  <div key={d}>
                    <FieldLabel htmlFor={`pp-an-${d}`}>{d}. sınıf cevap anahtarı</FieldLabel>
                    <input
                      id={`pp-an-${d}`}
                      className={inputCls}
                      value={anahtar[d] || ''}
                      onChange={(e) => setAnahtar((x) => ({ ...x, [d]: e.target.value }))}
                      placeholder="ABCDA BCDAB … (soru sırasıyla)"
                      spellCheck={false}
                      autoComplete="off"
                    />
                    <p className="mt-1 text-2xs text-muted tabular-nums">{anahtarTemizle(anahtar[d] || '').length} soru</p>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => dosya.current?.click()} disabled={mesgul}>
                {yol === 'excel' ? <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden /> : <FileText className="w-3.5 h-3.5" aria-hidden />} Dosya seç
              </button>
              {yol === 'excel' && (
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-28 text-xs" onClick={sablon}>
                  <Download className="w-3.5 h-3.5" aria-hidden /> Şablon indir
                </button>
              )}
              <input
                ref={dosya}
                type="file"
                accept={yol === 'excel' ? '.xlsx, .xls, .csv' : '.txt, .dat'}
                className="sr-only"
                aria-label={yol === 'excel' ? 'Excel dosyası' : 'Optik TXT dosyası'}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void oku(f);
                  e.target.value = '';
                }}
              />
              {ad && <span className="text-xs text-muted truncate max-w-full">{ad}</span>}
            </div>
            <p className="flex items-start gap-2 rounded-lg bg-info-soft px-2.5 py-2 text-xs text-info-fg">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
              {yol === 'excel'
                ? 'Sütunlar: Aday No, Doğru, Yanlış, Boş, Açık Uçlu (isteğe bağlı). Şablonda sınavın adayları hazır gelir.'
                : 'Aday no optikteki numara alanından okunur; ad ve kimlik numarası okunmaz. Tek kitapçık: bütün ders alanları sırayla anahtarla karşılaştırılır.'}{' '}
              {sinav.puan_yontemi === 'dyd3' ? 'Puan: doğru − yanlış ÷ 3.' : 'Puan: doğru sayısı.'}
            </p>
            {satirlar && (
              <>
                <p className="text-xs text-fg-2">
                  <strong className="text-fg">{iyi.length}</strong> adayın puanı kaydedilmeye hazır
                  {kotu.length > 0 && (
                    <>
                      , <strong className="text-warning-fg">{kotu.length}</strong> satır atlanacak
                    </>
                  )}
                  .
                </p>
                {iyi.length > 0 && (
                  <ul className="max-h-40 overflow-y-auto divide-y divide-line rounded-xl border border-line text-xs">
                    {iyi.slice(0, 100).map((s) => (
                      <li key={s.aday_no} className="flex gap-3 px-3 py-1.5 tabular-nums">
                        <span className="text-muted w-14 shrink-0">{s.aday_no}</span>
                        <span className="text-fg-2">
                          D {s.d} · Y {s.y} · B {s.b}
                          {s.acik !== null ? ` · Açık ${s.acik}` : ''}
                        </span>
                        <span className="ml-auto shrink-0 font-medium text-fg">{puanHesapla(sinav.puan_yontemi, s.d, s.y)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {kotu.length > 0 && (
                  <ul className="max-h-32 overflow-y-auto divide-y divide-line rounded-xl border border-line text-xs">
                    {kotu.slice(0, 100).map((s, i) => (
                      <li key={i} className="flex gap-3 px-3 py-1.5">
                        <span className="tabular-nums text-muted shrink-0">{s.kaynak}</span>
                        <span className="tabular-nums text-fg-2">{s.aday_no || '—'}</span>
                        <span className="ml-auto shrink-0 text-warning-fg">{s.sorun}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
            {uyari.slice(0, 2).map((u) => (
              <p key={u} className="text-xs text-warning-fg">
                {u}
              </p>
            ))}
          </>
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
