// ============================================================================
// Aşama 753: DIŞ ADAY — iki adım: bilgiler → kontrol et (taslak v1, ekran 2 paneli). Ortak Modal, sm.
//  MEB yazısı gereği yalnız ad soyad, okul, sınıf, veli adı ve iletişimi alınır (fotoğraf, TC, adres, doğum tarihi YOK).
//  Aydınlatma metninin veliye iletildiği işaretlenir (sürüm ve zaman kaydedilir).
// ============================================================================
import React, { useState } from 'react';
import { Info } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { FieldLabel, SelectBox, inputCls } from '../FormParts';
import { basariBildir } from '../../../lib/bildirim';
import { isValidEmail, normalizeTurkishPhone, PHONE_ERROR } from '../../../lib/importNormalize';
import { AYDINLATMA_SURUMU, type BursAday, type BursSinav } from '../../../lib/bursluluk/tipler';
import { bursAdayKaydet } from '../../../services/burslulukService';

export const AdayPenceresi: React.FC<{ sinav: BursSinav; aday: BursAday | null; onClose: () => void; onBitti: () => void }> = ({ sinav, aday, onClose, onBitti }) => {
  const [f, setF] = useState(() => ({
    ad_soyad: aday?.ad_soyad || '',
    okul: aday?.okul || '',
    duzey: aday?.duzey || sinav.duzeyler[0] || 0,
    veli_ad: aday?.veli_ad || '',
    veli_tel: aday?.veli_tel || '',
    veli_eposta: aday?.veli_eposta || '',
    kvkk: !!aday?.kvkk_at,
  }));
  const [adim, setAdim] = useState<1 | 2>(1);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const tel = normalizeTurkishPhone(f.veli_tel);

  const denetle = (): string | null => {
    if (f.ad_soyad.trim().replace(/\s+/g, ' ').length < 2) return 'Adayın adını ve soyadını yazın.';
    if (!sinav.duzeyler.includes(f.duzey)) return 'Sınıf düzeyini seçin.';
    if (!tel.valid) return PHONE_ERROR;
    if (f.veli_eposta.trim() && !isValidEmail(f.veli_eposta.trim())) return 'Veli e-posta adresi geçersiz.';
    if (!tel.value && !f.veli_eposta.trim()) return 'Sonucu bildirebilmek için veli telefonu ya da e-postası gerekli.';
    return null;
  };
  const ileri = () => {
    const h = denetle();
    setHata(h);
    if (!h) setAdim(2);
  };
  const kaydet = async () => {
    setMesgul(true);
    setHata(null);
    try {
      const r = await bursAdayKaydet({
        id: aday?.id,
        sinav_id: sinav.id,
        ad_soyad: f.ad_soyad.trim().replace(/\s+/g, ' '),
        okul: f.okul.trim(),
        duzey: f.duzey,
        veli_ad: f.veli_ad.trim(),
        veli_tel: tel.value,
        veli_eposta: f.veli_eposta.trim().toLowerCase(),
        kvkk: f.kvkk,
        kvkk_surum: AYDINLATMA_SURUMU,
      });
      basariBildir(aday ? 'Aday güncellendi' : `Aday eklendi · no ${r.aday_no}`);
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Aday kaydedilemedi.');
      setAdim(1);
      setMesgul(false);
    }
  };

  const ozet: Array<[string, string]> = [
    ['Ad soyad', f.ad_soyad.trim()],
    ['Okulu · sınıfı', `${f.okul.trim() || 'Okul yazılmadı'} · ${f.duzey}. sınıf`],
    ['Veli', [f.veli_ad.trim(), tel.value].filter(Boolean).join(' · ') || '—'],
    ['Veli e-postası', f.veli_eposta.trim() || 'Verilmedi'],
  ];

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title={aday ? `Aday ${aday.aday_no}` : 'Aday ekle'}
      description={`${sinav.ad} · adım ${adim} / 2 · ${adim === 1 ? 'bilgiler' : 'kontrol et'}`}
      footer={
        adim === 1 ? (
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose}>
              Vazgeç
            </button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={ileri}>
              Devam
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={() => setAdim(1)} disabled={mesgul}>
              Geri
            </button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void kaydet()} disabled={mesgul} aria-busy={mesgul}>
              {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </>
        )
      }
    >
      {adim === 1 ? (
        <div className="space-y-3">
          <div>
            <FieldLabel htmlFor="ba-ad">Ad soyad</FieldLabel>
            <input id="ba-ad" className={inputCls} value={f.ad_soyad} maxLength={120} autoComplete="off" onChange={(e) => set('ad_soyad', e.target.value)} />
          </div>
          <div className="grid gap-3 grid-cols-[1fr_7rem]">
            <div>
              <FieldLabel htmlFor="ba-okul" optional>
                Okulu
              </FieldLabel>
              <input id="ba-okul" className={inputCls} value={f.okul} maxLength={120} onChange={(e) => set('okul', e.target.value)} />
            </div>
            <div>
              <FieldLabel htmlFor="ba-duzey">Sınıfı</FieldLabel>
              <SelectBox id="ba-duzey" value={f.duzey} onChange={(e) => set('duzey', Number(e.target.value))}>
                {sinav.duzeyler.map((d) => (
                  <option key={d} value={d}>
                    {d}. sınıf
                  </option>
                ))}
              </SelectBox>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="ba-veli" optional>
              Veli adı soyadı
            </FieldLabel>
            <input id="ba-veli" className={inputCls} value={f.veli_ad} maxLength={120} onChange={(e) => set('veli_ad', e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="ba-tel">Veli telefonu</FieldLabel>
              <input id="ba-tel" type="tel" inputMode="tel" className={inputCls} value={f.veli_tel} maxLength={20} onChange={(e) => set('veli_tel', e.target.value)} placeholder="05xx xxx xx xx" />
            </div>
            <div>
              <FieldLabel htmlFor="ba-ep" optional>
                Veli e-postası
              </FieldLabel>
              <input id="ba-ep" type="email" inputMode="email" className={inputCls} value={f.veli_eposta} maxLength={160} onChange={(e) => set('veli_eposta', e.target.value)} />
            </div>
          </div>
          <p className="flex items-start gap-2 rounded-lg bg-info-soft px-2.5 py-2 text-xs text-info-fg">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
            MEB yazısına göre yalnız bu bilgiler istenir. Fotoğraf, kimlik numarası, adres ve doğum tarihi alınmaz.
          </p>
          {hata && (
            <p role="alert" className="text-xs font-semibold text-danger-fg">
              {hata}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <dl className="divide-y divide-line rounded-xl bg-surface-2 text-xs">
            {ozet.map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-3 px-3 py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right text-fg font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <label className="flex items-start gap-2 text-xs text-fg-2">
            <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[var(--color-brand)]" checked={f.kvkk} onChange={(e) => set('kvkk', e.target.checked)} />
            <span>
              Aydınlatma metni veliye okundu ya da iletildi (sürüm {AYDINLATMA_SURUMU}). Bilgiler yalnız bu sınavın yapılması ve sonucun veliye bildirilmesi için kullanılır.
            </span>
          </label>
          {!f.kvkk && <p className="text-xs text-warning-fg">Onay işaretlenmeden de kaydedilir; aday listede "Aydınlatma onayı yok" olarak görünür.</p>}
          <p className="text-xs text-muted">Kayıttan sonra aday numarası verilir.</p>
          {hata && (
            <p role="alert" className="text-xs font-semibold text-danger-fg">
              {hata}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
};
