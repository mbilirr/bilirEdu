// ============================================================================
// Aşama 456: YENİ TALEP — küçük pencere. Tür seçilir; satın alma ve arızada ürün satırları açılır.
//  Alıcıyı (müdür yardımcısı / müdür) öğretmen seçer. Alan hataları yerinde kalır; başarı ortak bildirimle.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { SelectBox } from '../FormParts';
import { bildir, basariBildir } from '../../../lib/bildirim';
import { TALEP_SINIR, TALEP_TURLERI, type TalepAlici, type TalepTur } from '../../../lib/talep';
import { talepAlicilari, talepOlustur } from '../../../services/talepService';

interface UrunSatiri {
  ad: string;
  adet: string;
  not: string;
}
const BOS_URUN: UrunSatiri = { ad: '', adet: '1', not: '' };
const BASLIK_IPUCU: Record<TalepTur, string> = {
  satin_alma: 'Ör. Fen laboratuvarı için malzeme',
  ariza: 'Ör. 8/A sınıfı tahtası çalışmıyor',
  ders: 'Ör. Dersi bahçede işlemek istiyoruz',
  etkinlik: 'Ör. Bilim şenliği',
  gezi: 'Ör. Müze gezisi',
  diger: 'Talebinizin kısa başlığı',
};
const YER_AD: Partial<Record<TalepTur, string>> = { ariza: 'Yer / sınıf', ders: 'Yer', etkinlik: 'Yer', gezi: 'Gidilecek yer' };

export const TalepFormu: React.FC<{ onClose: () => void; onGonderildi: () => void }> = ({ onClose, onGonderildi }) => {
  const [tur, setTur] = useState<TalepTur>('satin_alma');
  const [baslik, setBaslik] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [yer, setYer] = useState('');
  const [tarih, setTarih] = useState('');
  const [urunler, setUrunler] = useState<UrunSatiri[]>([{ ...BOS_URUN }]);
  const [alici, setAlici] = useState('');
  const [alicilar, setAlicilar] = useState<TalepAlici[] | null>(null);
  const [alicihata, setAlicihata] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);

  useEffect(() => {
    let iptal = false;
    talepAlicilari()
      .then((l) => {
        if (iptal) return;
        setAlicilar(l);
        if (l.length === 1) setAlici(l[0].id);
      })
      .catch((e) => !iptal && setAlicihata(e instanceof Error ? e.message : 'Yöneticiler okunamadı.'));
    return () => {
      iptal = true;
    };
  }, []);

  const urunAcik = tur === 'satin_alma' || tur === 'ariza';
  const tarihAcik = tur === 'ders' || tur === 'etkinlik' || tur === 'gezi';
  const bugun = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const urunDegistir = (i: number, k: keyof UrunSatiri, v: string) => setUrunler((l) => l.map((u, j) => (j === i ? { ...u, [k]: v } : u)));

  const gonder = async () => {
    setHata(null);
    const dolu = urunAcik ? urunler.filter((u) => u.ad.trim()) : [];
    if (baslik.trim().length < 3) return setHata('Başlık en az 3 karakter olmalı.');
    if (tur === 'satin_alma' && !dolu.length) return setHata('En az bir ürün yazın.');
    if (!alici) return setHata('Talebin gideceği yöneticiyi seçin.');
    setMesgul(true);
    try {
      const { bildirim } = await talepOlustur({
        tur,
        baslik: baslik.trim(),
        aciklama: aciklama.trim(),
        yer: YER_AD[tur] ? yer.trim() : '',
        tarih: tarihAcik ? tarih : '',
        urunler: dolu.map((u) => ({ ad: u.ad.trim(), adet: Math.max(1, Math.min(TALEP_SINIR.adet, parseInt(u.adet, 10) || 1)), not: u.not.trim() })),
        alici,
      });
      const secilen = alicilar?.find((a) => a.id === alici);
      if (bildirim.uyari) bildir({ tur: 'bilgi', baslik: 'Talebiniz kaydedildi', ayrinti: `Yöneticinin ana sayfasına düştü. Bildirim gönderilemedi: ${bildirim.uyari}` });
      else basariBildir('Talebiniz gönderildi', secilen ? `${secilen.ad} bilgilendirildi.` : undefined);
      onGonderildi();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Talep gönderilemedi.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="Yeni talep"
      description="Seçtiğiniz yöneticiye iletilir"
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => void gonder()} disabled={mesgul || !alicilar?.length}>
            {mesgul ? 'Gönderiliyor…' : 'Gönder'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-4">
        <fieldset>
          <legend className="ui-eyebrow mb-1.5">Talep türü</legend>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {TALEP_TURLERI.map((t) => (
              <button key={t.id} type="button" className="ui-secim font-medium" aria-pressed={tur === t.id} title={t.ipucu} onClick={() => setTur(t.id)}>
                {t.ad}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">Başlık</span>
          <input id="talep-baslik" className="ui-field h-8" value={baslik} maxLength={TALEP_SINIR.baslik} onChange={(e) => setBaslik(e.target.value)} placeholder={BASLIK_IPUCU[tur]} autoComplete="off" />
        </label>

        {urunAcik && (
          <fieldset>
            <legend className="ui-eyebrow mb-1.5">{tur === 'satin_alma' ? 'Ürünler' : 'Gerekli parça / ürün (isteğe bağlı)'}</legend>
            <div className="space-y-1.5">
              {urunler.map((u, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <input className="ui-field h-8 min-w-0 flex-1" value={u.ad} maxLength={TALEP_SINIR.urunAd} onChange={(e) => urunDegistir(i, 'ad', e.target.value)} placeholder="Ürün adı" aria-label={`${i + 1}. ürün adı`} autoComplete="off" />
                  <input className="ui-field h-8 w-16 text-center tabular-nums" inputMode="numeric" value={u.adet} onChange={(e) => urunDegistir(i, 'adet', e.target.value.replace(/\D/g, '').slice(0, 4))} aria-label={`${i + 1}. ürün adedi`} />
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon h-8 w-8 shrink-0" onClick={() => setUrunler((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : [{ ...BOS_URUN }]))} aria-label={`${i + 1}. ürünü kaldır`}>
                    <X className="w-3.5 h-3.5" aria-hidden />
                  </button>
                </div>
              ))}
            </div>
            {urunler.length < TALEP_SINIR.urun && (
              <button type="button" className="ui-link mt-2 inline-flex items-center gap-1" onClick={() => setUrunler((l) => [...l, { ...BOS_URUN }])}>
                <Plus className="w-3.5 h-3.5" aria-hidden /> Ürün ekle
              </button>
            )}
          </fieldset>
        )}

        {YER_AD[tur] && (
          <label className="block">
            <span className="ui-eyebrow mb-1.5 block">{YER_AD[tur]} (isteğe bağlı)</span>
            <input className="ui-field h-8" value={yer} maxLength={TALEP_SINIR.yer} onChange={(e) => setYer(e.target.value)} autoComplete="off" />
          </label>
        )}
        {tarihAcik && (
          <label className="block">
            <span className="ui-eyebrow mb-1.5 block">Planlanan tarih (isteğe bağlı)</span>
            <input type="date" className="ui-field h-8" value={tarih} min={bugun} onChange={(e) => setTarih(e.target.value)} />
          </label>
        )}

        <label className="block">
          <span className="ui-eyebrow mb-1.5 flex justify-between">
            <span>Açıklama (isteğe bağlı)</span>
            <span className="normal-case tracking-normal font-normal tabular-nums">
              {aciklama.length}/{TALEP_SINIR.aciklama}
            </span>
          </span>
          <textarea className="ui-field min-h-20 resize-y leading-relaxed" value={aciklama} maxLength={TALEP_SINIR.aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder="Neden gerekli, ne zaman?" />
        </label>

        <label className="block">
          <span className="ui-eyebrow mb-1.5 block">Kime gidecek</span>
          <SelectBox id="talep-alici" className="ui-field h-8 cursor-pointer" value={alici} onChange={(e) => setAlici(e.target.value)} disabled={!alicilar?.length}>
            <option value="">{alicilar === null ? 'Yükleniyor…' : 'Seçiniz'}</option>
            {(alicilar || []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.ad} · {a.rol}
              </option>
            ))}
          </SelectBox>
          {alicilar && !alicilar.length && <p className="text-2xs text-danger-fg mt-1">Kurumda talep alabilecek müdür yardımcısı ya da müdür tanımlı değil.</p>}
          {alicihata && <p className="text-2xs text-danger-fg mt-1">{alicihata}</p>}
        </label>

        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};

export default TalepFormu;
