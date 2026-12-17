// ============================================================================
// Aşama 456: TALEPLERİM — kişinin kendi talepleri (en yeni 200). Durum canlı değişir (onay, red, tamamlandı).
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { Check, ClipboardList, MessageSquare, RotateCcw, Undo2 } from 'lucide-react';
import { EmptyState } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, bildir, hataBildir } from '../../../lib/bildirim';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import type { Talep } from '../../../lib/talep';
import { talepGeriCek, talepNotEkle, talepTeslimAl, talepYenidenAc, taleplerim, type BildirimSonucu } from '../../../services/talepService';
import { NotPenceresi } from './NotPenceresi';
import { TalepSatiri } from './TalepSatiri';

export const Taleplerim: React.FC<{ surum: number; onYeni: () => void }> = ({ surum, onYeni }) => {
  const [liste, setListe] = useState<Talep[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const oku = useCallback(() => {
    taleplerim()
      .then((l) => {
        setListe(l);
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Talepleriniz okunamadı.'));
  }, []);
  useEffect(() => {
    oku();
  }, [oku, surum]);
  const sayfa = usePagedList(liste || [], liste ? liste.length : 0);
  const [mesgul, setMesgul] = useState<string | null>(null);
  const [pencere, setPencere] = useState<{ t: Talep; tur: 'yanit' | 'ac' } | null>(null); // Aşama 488

  const degistir = (y: Talep) => setListe((l) => (l ? l.map((x) => (x.id === y.id ? y : x)) : l));
  const uyar = (b: BildirimSonucu) => b.uyari && bildir({ tur: 'bilgi', baslik: 'Bildirim gönderilemedi', ayrinti: b.uyari });

  // Aşama 488: tamamlanan satın alma / arızada yazan teslim aldığını bildirir
  const teslimAl = async (t: Talep) => {
    setMesgul(t.id);
    try {
      degistir(await talepTeslimAl(t.id));
      basariBildir('Teslim alındı olarak işaretlendi');
    } catch (e) {
      hataBildir('Kaydedilemedi', e instanceof Error ? e.message : undefined);
      oku();
    } finally {
      setMesgul(null);
    }
  };

  // Aşama 485: yanlış gönderilen, henüz karar verilmemiş talep geri çekilir (yöneticiye ayrıca bildirim gitmez)
  const geriCek = async (t: Talep) => {
    const evet = await appConfirm({
      title: 'Talep geri çekilsin mi?',
      message: `"${t.baslik}" talebi ${t.alici_ad} adlı yöneticinin listesinde "Geri çekildi" olarak görünür; karar verilemez.`,
      confirmText: 'Geri çek',
      danger: false,
    });
    if (!evet) return;
    setMesgul(t.id);
    try {
      const yeni = await talepGeriCek(t.id);
      setListe((l) => (l ? l.map((x) => (x.id === yeni.id ? yeni : x)) : l));
      basariBildir('Talep geri çekildi');
    } catch (e) {
      hataBildir('Geri çekilemedi', e instanceof Error ? e.message : undefined);
      oku(); // başka biri bu arada karar vermiş olabilir: güncel durum gelsin
    } finally {
      setMesgul(null);
    }
  };

  if (hata && !liste) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!liste) return <Yukleniyor metin="Talepleriniz yükleniyor…" />;
  if (!liste.length)
    return (
      <div className="ui-card">
        <EmptyState
          icon={ClipboardList}
          title="Henüz talebiniz yok"
          description="Satın alma, arıza, etkinlik ya da gezi isteğinizi yazın; seçtiğiniz yöneticiye iletilir."
          action={
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={onYeni}>
              Yeni talep
            </button>
          }
        />
      </div>
    );
  return (
    <div className="space-y-2">
      {hata && <YuklemeHatasi mesaj="Liste güncellenemedi, gösterilen durum eski olabilir." onTekrar={oku} />} {/* Aşama 751 (B8-01) */}
      <ul className="space-y-2">
        {sayfa.visible.map((t) => (
          <TalepSatiri
            key={t.id}
            t={t}
            eylemler={
              <>
                {t.bilgi_bekliyor && (
                  <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere({ t, tur: 'yanit' })}>
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden /> Yanıtla
                  </button>
                )}
                {t.durum === 'bekliyor' && (
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" disabled={mesgul === t.id} onClick={() => void geriCek(t)}>
                    <Undo2 className="w-3.5 h-3.5" aria-hidden /> Geri çek
                  </button>
                )}
                {t.durum === 'tamamlandi' && !t.teslim_at && (t.tur === 'ariza' || t.tur === 'satin_alma') && (
                  <>
                    {t.tur === 'ariza' && (
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere({ t, tur: 'ac' })} title="Arıza giderilmedi, yeniden aç">
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden /> Sürüyor
                      </button>
                    )}
                    <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" disabled={mesgul === t.id} onClick={() => void teslimAl(t)}>
                      <Check className="w-3.5 h-3.5" aria-hidden /> {t.tur === 'ariza' ? 'Giderildi' : 'Teslim aldım'}
                    </button>
                  </>
                )}
              </>
            }
          />
        ))}
      </ul>
      <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} />
      {pencere && (
        <NotPenceresi
          t={pencere.t}
          onClose={() => setPencere(null)}
          ayar={
            pencere.tur === 'yanit'
              ? { baslik: 'Soruyu yanıtla', etiket: 'Yanıtınız', yerTutucu: 'Ör. İki sınıf etkileniyor', dugme: 'Gönder', aciklama: 'Yanıtınız yöneticiye iletilir; talep karar beklemeye devam eder.' }
              : { baslik: 'Arıza sürüyor', etiket: 'Ne oluyor?', yerTutucu: 'Ör. Tahta hâlâ açılmıyor', dugme: 'Yeniden aç', aciklama: 'Arıza yeniden açılır ve yöneticiye bildirim gider.' }
          }
          gonder={async (m) => {
            const r = pencere.tur === 'yanit' ? await talepNotEkle(pencere.t.id, m) : await talepYenidenAc(pencere.t.id, m);
            degistir(r.talep);
            setPencere(null);
            basariBildir(pencere.tur === 'yanit' ? 'Yanıtınız gönderildi' : 'Arıza yeniden açıldı');
            uyar(r.bildirim);
          }}
        />
      )}
    </div>
  );
};

export default Taleplerim;
