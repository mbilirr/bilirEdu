// ============================================================================
// Aşama 758: SONUÇ PENCERELERİ — burs kararı (bir ya da çok aday) ve tek adayın puanını elle düzenleme. Ortak Modal, sm.
//  Karar idarenindir: öneri (dilim) yalnız yol gösterir. 0 = burs yok; "Kararı kaldır" kararı siler.
// ============================================================================
import React, { useState } from 'react';
import { Modal } from '../../ui/kit';
import { FieldLabel, SelectBox, inputCls } from '../FormParts';
import { basariBildir, bilgiBildir } from '../../../lib/bildirim';
import { oranYaz, puanHesapla } from '../../../lib/bursluluk/puan';
import type { BursSinav, BursSonucSatiri } from '../../../lib/bursluluk/tipler';
import { bursKarar, bursPuanKaydet } from '../../../services/burslulukService';

const Hata: React.FC<{ metin: string | null }> = ({ metin }) =>
  metin ? (
    <p role="alert" className="text-xs font-semibold text-danger-fg">
      {metin}
    </p>
  ) : null;

export const KararPenceresi: React.FC<{ sinav: BursSinav; adaylar: BursSonucSatiri[]; onClose: () => void; onBitti: () => void }> = ({ sinav, adaylar, onClose, onBitti }) => {
  const tek = adaylar.length === 1 ? adaylar[0] : null;
  const oranlar = Array.from(new Set(sinav.dilimler.map((d) => d.oran))).sort((a, b) => b - a);
  const ilk = tek ? (tek.karar_oran ?? tek.oneri_oran ?? 0) : (oranlar[0] ?? 0);
  const [secim, setSecim] = useState<string>(oranlar.includes(ilk) || ilk === 0 ? String(ilk) : 'diger');
  const [diger, setDiger] = useState(String(ilk));
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  const kaydet = async (kaldir: boolean) => {
    const oran = kaldir ? null : secim === 'diger' ? Number(diger) : Number(secim);
    if (oran !== null && !(Number.isInteger(oran) && oran >= 0 && oran <= 100)) return setHata('Burs oranı 0 ile 100 arasında tam sayı olmalı.');
    setMesgul(true);
    setHata(null);
    try {
      const r = await bursKarar(
        adaylar.map((a) => a.id),
        oran,
      );
      if (r.atlanan) bilgiBildir(`${r.degisen} adayın kararı kaydedildi`, `${r.atlanan} aday atlandı (puanı yok ya da sonucu gönderildi).`);
      else basariBildir(kaldir ? 'Karar kaldırıldı' : `${r.degisen} adayın kararı kaydedildi`);
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Karar kaydedilemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="Burs kararı"
      description={tek ? `${tek.aday_no} · ${tek.ad_soyad}` : `${adaylar.length} aday`}
      footer={
        <>
          {tek && tek.karar_oran !== null && (
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-28 text-xs mr-auto" onClick={() => void kaydet(true)} disabled={mesgul}>
              Kararı kaldır
            </button>
          )}
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void kaydet(false)} disabled={mesgul} aria-busy={mesgul}>
            {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {tek && (
          <dl className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-lg bg-surface-2 px-2.5 py-2">
              <dt className="text-muted">Puan</dt>
              <dd className="font-semibold text-fg tabular-nums">{tek.puan ?? '—'}</dd>
            </div>
            <div className="rounded-lg bg-surface-2 px-2.5 py-2">
              <dt className="text-muted">Sıra</dt>
              <dd className="font-semibold text-fg tabular-nums">
                {tek.sira_no ?? '—'}
                {tek.esit ? ' (eşit)' : ''}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-2 px-2.5 py-2">
              <dt className="text-muted">Öneri</dt>
              <dd className="font-semibold text-fg">{oranYaz(tek.oneri_oran)}</dd>
            </div>
          </dl>
        )}
        <div>
          <FieldLabel htmlFor="kr-oran">Karar</FieldLabel>
          <SelectBox id="kr-oran" value={secim} onChange={(e) => setSecim(e.target.value)}>
            {oranlar.map((o) => (
              <option key={o} value={o}>
                %{o} burs
              </option>
            ))}
            <option value="0">Burs yok</option>
            <option value="diger">Başka oran…</option>
          </SelectBox>
        </div>
        {secim === 'diger' && (
          <div>
            <FieldLabel htmlFor="kr-diger">Oran (%)</FieldLabel>
            <input id="kr-diger" type="number" inputMode="numeric" min={0} max={100} className={inputCls} value={diger} onChange={(e) => setDiger(e.target.value)} />
          </div>
        )}
        {tek?.esit && <p className="text-xs text-warning-fg">Bu aday başka bir adayla aynı sırada. Eşitliği idare karara bağlar.</p>}
        <Hata metin={hata} />
      </div>
    </Modal>
  );
};

export const ElPuanPenceresi: React.FC<{ sinav: BursSinav; aday: BursSonucSatiri; onClose: () => void; onBitti: () => void }> = ({ sinav, aday, onClose, onBitti }) => {
  const [d, setD] = useState(aday.d === null ? '' : String(aday.d));
  const [y, setY] = useState(aday.y === null ? '' : String(aday.y));
  const [b, setB] = useState(aday.b === null ? '' : String(aday.b));
  const [acik, setAcik] = useState(aday.acik === null ? '' : String(aday.acik));
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const sayi = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
  const onizleme = puanHesapla(sinav.puan_yontemi, sayi(d), sayi(y) ?? 0);

  const kaydet = async (sil: boolean) => {
    const dn = sil ? null : sayi(d);
    if (!sil && dn === null) return setHata('Doğru sayısını yazın.');
    setMesgul(true);
    setHata(null);
    try {
      const r = await bursPuanKaydet(sinav.id, [{ aday_no: aday.aday_no, d: dn, y: sayi(y) ?? 0, b: sayi(b) ?? 0, acik: sayi(acik) }]);
      if (r.hatalar.length) {
        setHata(r.hatalar[0].hata);
        setMesgul(false);
        return;
      }
      basariBildir(sil ? 'Puan silindi' : 'Puan kaydedildi', 'Sıralamayı yenilemek için "Sırala"ya basın.');
      onBitti();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Puan kaydedilemedi.');
      setMesgul(false);
    }
  };

  const alan = (id: string, ad: string, v: string, set: (s: string) => void) => (
    <div>
      <FieldLabel htmlFor={id}>{ad}</FieldLabel>
      <input id={id} type="number" inputMode="numeric" min={0} className={inputCls} value={v} onChange={(e) => set(e.target.value)} />
    </div>
  );

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="Puanı düzenle"
      description={`${aday.aday_no} · ${aday.ad_soyad}`}
      footer={
        <>
          {aday.puan !== null && (
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm h-8 w-24 text-xs mr-auto" onClick={() => void kaydet(true)} disabled={mesgul}>
              Puanı sil
            </button>
          )}
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void kaydet(false)} disabled={mesgul} aria-busy={mesgul}>
            {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          {alan('ep-d', 'Doğru', d, setD)}
          {alan('ep-y', 'Yanlış', y, setY)}
          {alan('ep-b', 'Boş', b, setB)}
        </div>
        {alan('ep-acik', 'Açık uçlu puan (0-100, isteğe bağlı)', acik, setAcik)}
        <p className="text-xs text-muted">
          Puan: <strong className="text-fg tabular-nums">{onizleme ?? '—'}</strong> · {sinav.puan_yontemi === 'dyd3' ? 'doğru − yanlış ÷ 3' : 'doğru sayısı'}
          {sinav.esitlik === 'acik_uclu' ? ' · açık uçlu puan eşitliği bozar' : ''}
        </p>
        <Hata metin={hata} />
      </div>
    </Modal>
  );
};
