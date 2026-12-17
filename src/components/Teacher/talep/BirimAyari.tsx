// ============================================================================
// Aşama 456: SATIN ALMA BİRİMİ — kurumun satın alma birimi iletişimi (idare ayarlar). Birim sisteme girmez;
//  onaylanan satın alma / arıza talebi bu e-postaya kendiliğinden gider, WhatsApp numarası tek tık içindir.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Modal } from '../../ui/kit';
import { Yukleniyor } from '../../ui/Durum';
import { basariBildir } from '../../../lib/bildirim';
import { SelectBox } from '../FormParts';
import { TALEP_TURLERI, YER_LISTE, yerListesiCoz, type TalepAlici, type TalepAyar, type TalepTur } from '../../../lib/talep';
import { talepAliciAdaylari, talepAyarOku, talepAyarYaz, talepVarsayilanAyarOku, talepVarsayilanYaz, talepYerYaz, talepYerler } from '../../../services/talepService';

export const BirimAyari: React.FC<{ onClose: () => void; onKaydedildi: () => void }> = ({ onClose, onKaydedildi }) => {
  const [a, setA] = useState<TalepAyar | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [adaylar, setAdaylar] = useState<TalepAlici[]>([]); // Aşama 489: tür → varsayılan alıcı
  const [varsayilan, setVarsayilan] = useState<Partial<Record<TalepTur, string>>>({});
  const [varsayilanOk, setVarsayilanOk] = useState(false); // Aşama 747: okunamadıysa kayıtta yazılmaz
  const [yerMetni, setYerMetni] = useState(''); // Aşama 498: her satıra bir yer
  const [yerIlk, setYerIlk] = useState('');
  useEffect(() => {
    let iptal = false;
    talepAyarOku()
      .then((x) => !iptal && setA(x))
      .catch((e) => !iptal && setHata(e instanceof Error ? e.message : 'Ayar okunamadı.'));
    talepAliciAdaylari()
      .then((l) => !iptal && setAdaylar(l))
      .catch(() => undefined); // 489 kurulu değilse bölüm gizli kalır
    talepVarsayilanAyarOku()
      .then((m) => {
        if (iptal) return;
        setVarsayilan(m);
        setVarsayilanOk(true);
      })
      .catch(() => undefined); // Aşama 747: okunamazsa varsayılanlara dokunulmaz
    void talepYerler().then((l) => {
      if (iptal) return;
      setYerMetni(l.join('\n'));
      setYerIlk(l.join('\n'));
    });
    return () => {
      iptal = true;
    };
  }, []);
  const kaydet = async () => {
    if (!a) return;
    setMesgul(true);
    setHata(null);
    try {
      await talepAyarYaz(a);
      if (adaylar.length && varsayilanOk) await talepVarsayilanYaz(varsayilan); // Aşama 747
      if (yerMetni !== yerIlk) await talepYerYaz(yerListesiCoz(yerMetni)); // Aşama 498: yalnız değiştiyse
      basariBildir('Satın alma birimi kaydedildi');
      onKaydedildi();
      onClose();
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
      title="Talep ayarları"
      description="Satın alma birimi ve türe göre varsayılan alıcı"
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => void kaydet()} disabled={mesgul || !a}>
            {mesgul ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-4">
        {!a && !hata && <Yukleniyor metin="Yükleniyor…" />}
        {a && (
          <>
            <label className="block">
              <span className="ui-eyebrow mb-1.5 block">Birim adı</span>
              <input className="ui-field h-8" value={a.birim_ad} maxLength={120} onChange={(e) => setA({ ...a, birim_ad: e.target.value })} placeholder="Ör. Satın Alma Birimi" autoComplete="off" />
            </label>
            <label className="block">
              <span className="ui-eyebrow mb-1.5 block">Birim e-postası</span>
              <input type="text" inputMode="email" className="ui-field h-8" value={a.birim_eposta} maxLength={240} onChange={(e) => setA({ ...a, birim_eposta: e.target.value })} placeholder="birim@okul.com" autoComplete="off" />
              <span className="text-2xs text-muted mt-1 block">Birden fazla adres için virgülle ayırın (en çok 3).</span>
            </label>
            <label className="block">
              <span className="ui-eyebrow mb-1.5 block">WhatsApp telefonu (isteğe bağlı)</span>
              <input type="tel" className="ui-field h-8" value={a.birim_telefon} maxLength={20} onChange={(e) => setA({ ...a, birim_telefon: e.target.value })} placeholder="05xx xxx xx xx" autoComplete="off" />
            </label>
            <label className="flex items-start gap-2 text-xs text-fg-2 cursor-pointer">
              <input type="checkbox" className="mt-0.5 accent-brand" checked={a.otomatik} onChange={(e) => setA({ ...a, otomatik: e.target.checked })} />
              <span>
                <strong className="text-fg">Onaylayınca e-postayı kendiliğinden gönder.</strong> Kapalıysa her talepte "Birime gönder" düğmesine basılır.
              </span>
            </label>
            {adaylar.length > 0 && varsayilanOk && (
              <fieldset className="border-t border-line pt-3">
                <legend className="ui-eyebrow mb-1.5">Varsayılan alıcı (türe göre)</legend>
                <p className="text-2xs text-muted mb-2">Öğretmen yeni talep açarken kutu bu kişiyle dolar; yine değiştirebilir.</p>
                <div className="space-y-1.5">
                  {TALEP_TURLERI.map((t) => (
                    <label key={t.id} className="flex items-center gap-2">
                      <span className="w-28 shrink-0 text-xs text-fg-2">{t.ad}</span>
                      <SelectBox className="ui-field h-8 min-w-0 flex-1 cursor-pointer" value={varsayilan[t.id] || ''} onChange={(e) => setVarsayilan((m) => ({ ...m, [t.id]: e.target.value }))}>
                        <option value="">Seçiniz</option>
                        {adaylar.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.ad} · {x.rol}
                          </option>
                        ))}
                      </SelectBox>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {/* Aşama 751 (B4-01): yer listesi alıcı adaylarından bağımsız (müdür tanımlı değilse de düzenlenir) */}
            <label className="block border-t border-line pt-3">
              <span className="ui-eyebrow mb-1.5 flex justify-between">
                <span>Yerler / derslikler</span>
                <span className="normal-case tracking-normal font-normal tabular-nums">
                  {yerListesiCoz(yerMetni).length}/{YER_LISTE.en}
                </span>
              </span>
              <textarea className="ui-field min-h-20 resize-y leading-relaxed" value={yerMetni} onChange={(e) => setYerMetni(e.target.value)} placeholder={'8/A\nFen laboratuvarı\nKütüphane'} />
              <span className="text-2xs text-muted mt-1 block">Her satıra bir yer (Excel sütunu yapıştırılabilir). Doluysa arıza formunda seçim kutusu çıkar; boşsa öğretmen yazar.</span>
            </label>
          </>
        )}
        {hata && (
          <p className="text-xs text-danger-fg" role="alert">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};

export default BirimAyari;
