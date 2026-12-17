// ============================================================================
// Aşama 753: EXCEL'DEN DIŞ ADAY — dosya → önizleme (sorunlu satırlar ayrı) → yükle. Ortak Modal, sm.
//  Okuma ortak Excel yardımcılarıyla (çok sayfa, Türkçe CSV, başlık satırı arama). TC sütunu okunmaz.
//  Sunucu her satırı yeniden denetler; reddedilen satır numarasıyla bildirilir.
// ============================================================================
import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, FileSpreadsheet, Info } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { basariBildir, bilgiBildir } from '../../../lib/bildirim';
import { excelSayfalariniOku, sheetSource } from '../../../lib/importNormalize';
import { ADAY_SUTUNLARI, adaySatirlariniOku, type AdaySatiri } from '../../../lib/bursluluk/adayExcel';
import { AYDINLATMA_SURUMU, type BursSinav } from '../../../lib/bursluluk/tipler';
import { bursAdayToplu } from '../../../services/burslulukService';

const SABLON_BASLIK = ['Ad Soyad', 'Okul', 'Sınıf', 'Veli Adı Soyadı', 'Veli Telefonu', 'Veli E-posta'];

export const AdayExcelPenceresi: React.FC<{ sinav: BursSinav; onClose: () => void; onBitti: () => void }> = ({ sinav, onClose, onBitti }) => {
  const dosya = useRef<HTMLInputElement>(null);
  const [ad, setAd] = useState('');
  const [satirlar, setSatirlar] = useState<AdaySatiri[] | null>(null);
  const [tcVar, setTcVar] = useState(false);
  const [kvkk, setKvkk] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [sunucuHata, setSunucuHata] = useState<Array<{ satir: number; hata: string }>>([]);
  const [mesgul, setMesgul] = useState(false);
  const iyi = (satirlar || []).filter((s) => !s.sorun);
  const kotu = (satirlar || []).filter((s) => s.sorun);

  const oku = async (f: File) => {
    setAd(f.name);
    setHata(null);
    setSunucuHata([]);
    try {
      const buf = await f.arrayBuffer();
      const src = sheetSource(buf, 'array');
      const wb = XLSX.read(src.data, { type: src.type, cellDates: true });
      const { headers, rows } = excelSayfalariniOku(wb, XLSX.utils, ADAY_SUTUNLARI);
      const r = adaySatirlariniOku(headers, rows, sinav.duzeyler);
      if (!r.satirlar.length) throw new Error('Dosyada aday satırı bulunamadı. Başlık satırında "Ad Soyad" ve "Sınıf" olmalı.');
      setSatirlar(r.satirlar);
      setTcVar(r.tcVar);
    } catch (e) {
      setSatirlar(null);
      setHata(e instanceof Error && e.message.startsWith('Dosyada') ? e.message : 'Dosya okunamadı. Excel (.xlsx, .xls) ya da CSV olmalı.');
    }
  };

  const sablon = () => {
    const ws = XLSX.utils.aoa_to_sheet([SABLON_BASLIK, ['Örnek Aday', 'Örnek Ortaokulu', String(sinav.duzeyler[0] || 5), 'Örnek Veli', '0532 000 00 00', '']]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Adaylar');
    XLSX.writeFile(wb, 'Bursluluk_Aday_Sablonu.xlsx');
  };

  const yukle = async () => {
    setMesgul(true);
    setHata(null);
    try {
      const r = await bursAdayToplu(
        sinav.id,
        iyi.map((s) => ({ satir: s.satir, ad_soyad: s.ad_soyad, okul: s.okul, duzey: s.duzey as number, veli_ad: s.veli_ad, veli_tel: s.veli_tel, veli_eposta: s.veli_eposta, kvkk_surum: AYDINLATMA_SURUMU })),
        kvkk,
      );
      if (r.hatalar.length) {
        setSunucuHata(r.hatalar);
        bilgiBildir(`${r.eklenen} aday eklendi`, `${r.hatalar.length} satır eklenmedi; sebepleri pencerede.`);
        setSatirlar(null);
        setMesgul(false);
        return;
      }
      basariBildir(`${r.eklenen} aday eklendi`);
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Adaylar yüklenemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : sunucuHata.length ? onBitti : onClose}
      size="sm"
      title="Excel'den aday yükle"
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
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void yukle()} disabled={mesgul || !iyi.length} aria-busy={mesgul}>
              {mesgul ? 'Yükleniyor…' : 'Yükle'}
            </button>
          </>
        )
      }
    >
      <div className="space-y-3">
        {sunucuHata.length > 0 ? (
          <>
            <p className="text-xs text-fg-2">Aşağıdaki satırlar eklenmedi. Dosyada düzeltip yalnız bu satırları yeniden yükleyebilirsiniz.</p>
            <ul className="max-h-64 overflow-y-auto divide-y divide-line rounded-xl border border-line text-xs">
              {sunucuHata.map((h) => (
                <li key={h.satir} className="flex gap-3 px-3 py-1.5">
                  <span className="tabular-nums text-muted w-14 shrink-0">Satır {h.satir}</span>
                  <span className="text-danger-fg">{h.hata}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => dosya.current?.click()} disabled={mesgul}>
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden /> Dosya seç
              </button>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-28 text-xs" onClick={sablon}>
                <Download className="w-3.5 h-3.5" aria-hidden /> Şablon indir
              </button>
              <input
                ref={dosya}
                type="file"
                accept=".xlsx, .xls, .csv"
                className="sr-only"
                aria-label="Excel dosyası"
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
              Sütunlar: Ad Soyad, Okul, Sınıf, Veli Adı Soyadı, Veli Telefonu, Veli E-posta. Kimlik numarası sütunu varsa okunmaz.
            </p>
            {satirlar && (
              <>
                <p className="text-xs text-fg-2">
                  <strong className="text-fg">{iyi.length}</strong> satır yüklenmeye hazır
                  {kotu.length > 0 && (
                    <>
                      , <strong className="text-warning-fg">{kotu.length}</strong> satır atlanacak
                    </>
                  )}
                  .{tcVar && ' Dosyadaki kimlik numarası sütunu okunmadı.'}
                </p>
                {kotu.length > 0 && (
                  <ul className="max-h-40 overflow-y-auto divide-y divide-line rounded-xl border border-line text-xs">
                    {kotu.slice(0, 100).map((s) => (
                      <li key={s.satir} className="flex gap-3 px-3 py-1.5">
                        <span className="tabular-nums text-muted w-14 shrink-0">Satır {s.satir}</span>
                        <span className="min-w-0 truncate text-fg-2">{s.ad_soyad || '—'}</span>
                        <span className="ml-auto shrink-0 text-warning-fg">{s.sorun}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <label className="flex items-start gap-2 text-xs text-fg-2">
                  <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[var(--color-brand)]" checked={kvkk} onChange={(e) => setKvkk(e.target.checked)} />
                  <span>Bu listedeki velilere aydınlatma metni iletildi (sürüm {AYDINLATMA_SURUMU}).</span>
                </label>
              </>
            )}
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
