// ============================================================================
// Aşama 411: davet / hatırlatma gönderim paneli (küçük pencere).
//  Yalnız işaretlenen veliler. E-posta: sunucu gönderir (kurum / öğretmen hesabı; aynı gönderimde ve hatırlatmada aynı gün
//  ikinci kez gitmez). SMS: sunucu gönderir (okulun SMS sağlayıcısı; ücretli; Türkçe karaktersiz tek SMS; hatırlatma
//  SMS'i yalnız hazır metin). WhatsApp: öğretmenin kendi WhatsApp'ında sırayla açılır (ücretsiz); her açılış kaydedilir.
//  Metinde öğrenci adı ve puan yok; bağlantı her öğrenciye ayrı (sunucu imzalar). Dondurulmuş kurumda sunucu reddeder.
// ============================================================================
import React, { useMemo, useRef, useState } from 'react';
import { Mail, MessageCircle, MessageSquareText, Send } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import {
  kapanisYazi,
  randevuDavetMetni,
  randevuDavetSms,
  randevuHatirlatmaMetni,
  randevuHatirlatmaSms,
  saatYazi,
  whatsappMesaji,
  whatsappUrl,
  type GonderimOgrenci,
  type Toplanti,
} from '../../../lib/veliRandevu';
import { veliRandevuGonder, veliRandevuLinkleri, veliWhatsappKaydet, type RandevuGonderSonuc } from '../../../services/veliIletisimService';

export type Secim = Map<string, Set<number>>; // öğrenci → veli sıraları

interface SiraSatir {
  ogrenci: GonderimOgrenci;
  /** sunucunun bu gönderimde açtığı / bulduğu davet */
  davet: string;
  sira: number;
  ad: string;
  tel: string;
  mesaj: string;
}

const yeniKimlik = () => `vr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const GonderimPaneli: React.FC<{
  toplanti: Toplanti;
  tur: 'davet' | 'hatirlatma';
  ogrenciler: GonderimOgrenci[];
  secim: Secim;
  onBitti: () => void;
  onClose: () => void;
}> = ({ toplanti, tur, ogrenciler, secim, onBitti, onClose }) => {
  const hat = tur === 'hatirlatma';
  // hatırlatmada yalnız randevusu olanlar
  const hedef = useMemo(
    () =>
      ogrenciler
        .filter((o) => secim.has(o.id) && (!hat || o.saat !== null))
        .map((o) => ({ o, veliler: o.veliler.filter((v) => secim.get(o.id)?.has(v.sira)) }))
        .filter((x) => x.veliler.length),
    [ogrenciler, secim, hat]
  );
  const atlanan = hat ? ogrenciler.filter((o) => secim.has(o.id) && o.saat === null).length : 0;
  const epostali = hedef.reduce((n, x) => n + x.veliler.filter((v) => v.eposta).length, 0);
  const telli = hedef.reduce((n, x) => n + x.veliler.filter((v) => v.tel).length, 0);
  const toplam = hedef.reduce((n, x) => n + x.veliler.length, 0);
  const [eposta, setEposta] = useState(epostali > 0);
  const [wa, setWa] = useState(telli > 0);
  const [sms, setSms] = useState(false); // ücretli: bilerek seçilir
  const [mesgul, setMesgul] = useState(false);
  const [sira, setSira] = useState<SiraSatir[] | null>(null);
  const [adim, setAdim] = useState(0);
  const sendId = useRef(yeniKimlik());
  const ornek = hedef[0];
  const ornekMetin = hat ? randevuHatirlatmaMetni(toplanti.tarih, ornek?.o.saat ?? toplanti.bas_saat) : randevuDavetMetni(toplanti.tarih);
  const ornekSms = hat
    ? randevuHatirlatmaSms(toplanti.tarih, ornek?.o.saat ?? toplanti.bas_saat)
    : randevuDavetSms(toplanti.tarih, 'https://www.biliredu.com/?randevu=…', toplanti.kapanis_at);
  // karakter sayısı gerçek uzunluktaki bağlantıyla (imzalı bağlantı 45 karakter)
  const smsUzunluk = hat ? ornekSms.length : randevuDavetSms(toplanti.tarih, `https://www.biliredu.com/?randevu=${'x'.repeat(45)}`, toplanti.kapanis_at).length;

  const sonucYaz = (r: RandevuGonderSonuc) => {
    const p: string[] = [];
    if (eposta && epostali) {
      if (r.sent) p.push(`${r.sent} e-posta gitti`);
      if (r.skipped) p.push(`${r.skipped} veliye e-posta daha önce gitmişti`);
      if (r.failed) p.push(`${r.failed} e-posta gönderilemedi`);
    }
    const sm = r.sms;
    if (sm) {
      if (!sm.live && sm.dry) p.push(`SMS deneme modunda: ${sm.dry} SMS gerçekte gönderilmedi`);
      if (sm.sent) p.push(`${sm.sent} SMS gitti`);
      if (sm.skipped) p.push(`${sm.skipped} veliye SMS daha önce gitmişti`);
      if (sm.limited) p.push(`günlük SMS sınırı: ${sm.limited} SMS gitmedi`);
      if (sm.failed) p.push(`${sm.failed} SMS gönderilemedi`);
    }
    const kotu = !!(r.failed || sm?.failed || sm?.limited);
    if (kotu) hataBildir('Bazı mesajlar gönderilemedi', p.join(' · ') || r.errors?.[0] || sm?.errors?.[0]);
    else basariBildir(hat ? 'Hatırlatma gönderildi' : 'Davet gönderildi', p.join(' · ') || 'Gidecek yeni mesaj yoktu.');
  };

  const gonder = async () => {
    setMesgul(true);
    try {
      if ((eposta && epostali) || (sms && telli)) {
        const r = await veliRandevuGonder({
          toplanti: toplanti.id,
          tur,
          sendId: sendId.current,
          kanallar: { eposta: eposta && epostali > 0, sms: sms && telli > 0 },
          secim: hedef.map((x) => ({ student_id: x.o.id, veliler: x.veliler.map((v) => v.sira) })),
        });
        sonucYaz(r);
      }
      if (wa && telli) {
        const linkler = await veliRandevuLinkleri(
          toplanti.id,
          hedef.map((x) => x.o.id)
        );
        const link = new Map(linkler.map((l) => [l.student_id, l]));
        const satirlar: SiraSatir[] = [];
        for (const x of hedef)
          for (const v of x.veliler)
            if (v.tel)
              satirlar.push({
                ogrenci: x.o,
                davet: link.get(x.o.id)?.davet_id || x.o.davet_id || '',
                sira: v.sira,
                ad: [v.yakinlik, v.ad].filter(Boolean).join(' · ') || 'Veli',
                tel: v.tel,
                mesaj: whatsappMesaji(
                  hat ? randevuHatirlatmaMetni(toplanti.tarih, x.o.saat ?? toplanti.bas_saat) : randevuDavetMetni(toplanti.tarih),
                  link.get(x.o.id)?.url || '',
                  hat ? undefined : kapanisYazi(toplanti.kapanis_at)
                ),
              });
        setSira(satirlar);
        setAdim(0);
      } else {
        onBitti();
      }
    } catch (e) {
      hataBildir('Gönderilemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(false);
    }
  };

  const ac = async (s: SiraSatir) => {
    window.open(whatsappUrl(s.tel, s.mesaj), '_blank', 'noopener');
    try {
      if (s.davet) await veliWhatsappKaydet(s.davet, s.sira, tur);
    } catch {
      /* kayıt yazılamasa da mesaj açıldı; liste sonraki okumada düzelir */
    }
    setAdim((n) => n + 1);
  };

  // WhatsApp sırası
  if (sira) {
    const s = sira[adim];
    return (
      <Modal
        open
        onClose={onBitti}
        size="sm"
        icon={MessageCircle}
        title="WhatsApp sırası"
        description={`${Math.min(adim + 1, sira.length)} / ${sira.length} veli`}
        id="veli-wa-sira"
        footer={
          s ? (
            <>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={() => setAdim((n) => n + 1)}>
                Atla
              </button>
              <button type="button" className="ui-btn ui-btn-success ui-btn-sm h-8 w-32" onClick={() => void ac(s)}>
                WhatsApp'ta aç
              </button>
            </>
          ) : (
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24" onClick={onBitti}>
              Bitti
            </button>
          )
        }
      >
        <div className="px-5 py-4 space-y-3">
          {s ? (
            <>
              <div>
                <p className="text-sm font-semibold text-fg">{s.ad}</p>
                <p className="text-xs text-muted">
                  {s.ogrenci.ad} velisi · {s.tel}
                </p>
              </div>
              <p className="text-xs text-fg-2 bg-surface-2 rounded-lg px-3 py-2 whitespace-pre-line break-words">{s.mesaj}</p>
              <p className="text-2xs text-muted">Mesaj kendi WhatsApp'ınızda açılır; “Gönder”e siz basarsınız. Sonra buraya dönüp sıradakine geçin.</p>
            </>
          ) : (
            <p className="text-sm text-fg">Sıra bitti. Açılan mesajlar veli başına kaydedildi.</p>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={Send}
      title={hat ? 'Randevu hatırlatması' : 'Randevu daveti'}
      description={`${toplam} veli seçildi${atlanan ? ` · ${atlanan} öğrencinin randevusu yok, atlanır` : ''}`}
      id="veli-gonderim"
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28" onClick={() => void gonder()} disabled={mesgul || !toplam || (!eposta && !wa && !sms)}>
            {mesgul ? 'Gönderiliyor…' : hat ? 'Hatırlat' : 'Gönder'}
          </button>
        </>
      }
    >
      <div className="px-5 py-4 space-y-4">
        <div>
          <p className="ui-eyebrow mb-1.5">{hat ? 'Hazır metin (değiştirilemez)' : 'Mesaj'}</p>
          <p className="text-xs text-fg-2 bg-surface-2 rounded-lg px-3 py-2">{ornekMetin}</p>
          <p className="text-2xs text-muted mt-1.5">
            {hat ? 'Gün ve saat her velinin kendi randevusundan dolar. ' : `Son gün ${kapanisYazi(toplanti.kapanis_at)}. `}
            Metinde öğrenci adı yok; bağlantı her öğrenciye ayrı.
          </p>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="ui-eyebrow mb-1.5">Gönderim yolu</legend>
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" className="w-4 h-4" checked={eposta} disabled={!epostali} onChange={(e) => setEposta(e.target.checked)} />
            <Mail className="w-4 h-4 text-muted" aria-hidden />
            <span className="flex-1">E-posta</span>
            <span className="text-xs text-muted tabular-nums">
              {epostali} / {toplam} veli
            </span>
          </label>
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" className="w-4 h-4" checked={sms} disabled={!telli} onChange={(e) => setSms(e.target.checked)} />
            <MessageSquareText className="w-4 h-4 text-muted" aria-hidden />
            <span className="flex-1">
              SMS <span className="text-2xs text-muted">· ücretli, okulun SMS kontöründen</span>
            </span>
            <span className="text-xs text-muted tabular-nums">
              {telli} / {toplam} veli
            </span>
          </label>
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" className="w-4 h-4" checked={wa} disabled={!telli} onChange={(e) => setWa(e.target.checked)} />
            <MessageCircle className="w-4 h-4 text-muted" aria-hidden />
            <span className="flex-1">WhatsApp sırası (kendi telefonunuzdan)</span>
            <span className="text-xs text-muted tabular-nums">
              {telli} / {toplam} veli
            </span>
          </label>
        </fieldset>
        {sms && (
          <div>
            <p className="ui-eyebrow mb-1.5">SMS metni ({smsUzunluk} karakter · {smsUzunluk <= 160 ? 'tek SMS' : `${Math.ceil(smsUzunluk / 153)} SMS`})</p>
            <p className="text-xs text-fg-2 bg-surface-2 rounded-lg px-3 py-2 break-all">{ornekSms}</p>
            <p className="text-2xs text-muted mt-1.5">Veliye ücret çıkmaz; her SMS okulun sağlayıcısındaki kontörden düşer. Aynı veliye aynı gün ikinci hatırlatma gitmez.</p>
          </div>
        )}
        {hat && ornek && ornek.o.saat !== null && (
          <p className="text-2xs text-muted">
            Örnek: {ornek.o.ad} · {saatYazi(ornek.o.saat)}
          </p>
        )}
      </div>
    </Modal>
  );
};
