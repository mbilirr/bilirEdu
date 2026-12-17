// ============================================================================
// Aşama 761: KAYIT DURUMU — durum, kısa not (300) ve "Kayıt oldu"da isteğe bağlı öğrenci kaydı eşleşmesi. Ortak Modal, sm.
//  Öğrenci adla aranır (en az 2 harf; sunucu kurumun etkin öğrencilerinden en çok 20 döndürür). Aday bilgisi öğrenciye kopyalanmaz.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { FieldLabel, chipCls, inputCls } from '../FormParts';
import { basariBildir } from '../../../lib/bildirim';
import { oranYaz } from '../../../lib/bursluluk/puan';
import { KAYIT_DURUMLARI } from '../../../lib/bursluluk/kayit';
import type { BursKayitOgrenci, BursKayitSatiri, KayitDurum } from '../../../lib/bursluluk/tipler';
import { bursKayitEslestir, bursKayitKaydet, bursKayitOgrenciAra } from '../../../services/burslulukService';

type Secim = { id: string; ad: string; sinif: string } | null;

export const KayitPenceresi: React.FC<{ aday: BursKayitSatiri; ilkDurum?: KayitDurum; onClose: () => void; onBitti: () => void }> = ({ aday, ilkDurum, onClose, onBitti }) => {
  const [durum, setDurum] = useState<KayitDurum | null>(ilkDurum ?? aday.kayit_durum);
  const [not, setNot] = useState(aday.kayit_not || '');
  const ilkOgrenci: Secim = aday.kayit_student_id ? { id: aday.kayit_student_id, ad: aday.ogrenci_ad || 'Öğrenci', sinif: aday.ogrenci_sinif || '' } : null;
  const [ogrenci, setOgrenci] = useState<Secim>(ilkOgrenci);
  const [ara, setAra] = useState('');
  const [bulunan, setBulunan] = useState<BursKayitOgrenci[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  // ad aramasi: 300 ms bekler; 2 harften kısaysa istek atılmaz
  useEffect(() => {
    const q = ara.trim();
    if (q.length < 2) {
      setBulunan(null);
      return;
    }
    let iptal = false;
    const t = window.setTimeout(() => {
      bursKayitOgrenciAra(aday.id, q)
        .then((l) => !iptal && setBulunan(l))
        .catch((e) => !iptal && setHata(e instanceof Error ? e.message : 'Öğrenciler aranamadı.'));
    }, 300);
    return () => {
      iptal = true;
      window.clearTimeout(t);
    };
  }, [ara, aday.id]);

  const kaydet = async () => {
    setMesgul(true);
    setHata(null);
    try {
      await bursKayitKaydet([aday.id], durum, not.trim());
      if (durum === 'kayit_oldu' && (ogrenci?.id || null) !== (ilkOgrenci?.id || null)) await bursKayitEslestir(aday.id, ogrenci?.id || null);
      basariBildir('Kayıt durumu kaydedildi');
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Kaydedilemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="Kayıt durumu"
      description={`${aday.ad_soyad} · ${aday.aday_no} · ${aday.duzey}. sınıf · burs: ${oranYaz(aday.karar_oran)}`}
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
      <div className="space-y-3">
        <div>
          <p className="text-xs font-medium text-fg mb-1.5">Durum</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kayıt durumu">
            {KAYIT_DURUMLARI.map((d) => (
              <button key={d.ad} type="button" className={chipCls(durum === d.k)} aria-pressed={durum === d.k} onClick={() => setDurum(d.k)}>
                {d.ad}
              </button>
            ))}
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="kt-not" optional>
            Not
          </FieldLabel>
          <input id="kt-not" className={inputCls} value={not} maxLength={300} onChange={(e) => setNot(e.target.value)} placeholder="Ör. Cuma tekrar aranacak, kardeşi de gelecek" />
        </div>
        {durum === 'kayit_oldu' && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-fg">
              Öğrenci kaydı <span className="font-normal text-muted">(isteğe bağlı; öğrenci kurumda kayıtlıysa)</span>
            </p>
            {ogrenci ? (
              <div className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs">
                <span className="min-w-0 flex-1 truncate text-fg">
                  {ogrenci.ad}
                  {ogrenci.sinif && <span className="text-muted"> · {ogrenci.sinif}</span>}
                </span>
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-24 text-xs" onClick={() => setOgrenci(null)} disabled={mesgul}>
                  <X className="w-3.5 h-3.5" aria-hidden /> Kaldır
                </button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
                  <input className={cx(inputCls, 'pl-8')} value={ara} onChange={(e) => setAra(e.target.value)} placeholder="Öğrenci adı yazın (en az 2 harf)" aria-label="Öğrenci ara" />
                </div>
                {bulunan && (
                  <ul className="max-h-48 overflow-y-auto divide-y divide-line rounded-xl border border-line">
                    {!bulunan.length ? (
                      <li className="px-3 py-3 text-center text-xs text-muted">Bu adla etkin öğrenci yok.</li>
                    ) : (
                      bulunan.map((o) => (
                        <li key={o.id}>
                          <button
                            type="button"
                            className={cx('flex w-full items-center gap-2 px-3 py-2 text-left text-xs', o.bagli ? 'text-muted cursor-not-allowed' : 'text-fg hover:bg-surface-2')}
                            disabled={o.bagli}
                            onClick={() => setOgrenci({ id: o.id, ad: o.ad, sinif: o.sinif })}
                          >
                            <span className="min-w-0 flex-1 truncate">{o.ad}</span>
                            <span className="text-muted">{o.sinif}</span>
                            {o.bagli && <span className="ui-chip ui-chip-neutral">Başka adayda</span>}
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </>
            )}
          </div>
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
