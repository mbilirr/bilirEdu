// ============================================================================
// Aşama 505: Koçluk › öğrenci penceresi › "Görüşmeler" ve "Kapatılan uyarılar".
//  • Görüşme: tarih, tür (yüz yüze / telefon / çevrim içi), not (yalnız koç, müdür, rehberlik), alınan karar
//    (öğrenci "Koçum" kartında görür, 506) ve sonraki görüşme. Yazma yalnız grubun koçunda (açık grup);
//    düzeltme ve silme yalnız yazanda. Liste en yeni 3, "Tümü" ile 20'ye kadar.
//  • Kapatılan uyarılar: "İlgilendim" ile kapatılanlar (son 90 gün): uyarı, yapılan, kim, ne zaman; kapatan geri alır.
//  Veriler KocOgrenciEki'nin tek okumasından (kocluk_ogrenci_ek) gelir; değişince onDegisti ile yeniden okunur.
// ============================================================================
import React, { useState } from 'react';
import { CalendarPlus, Pencil, Trash2, Undo2 } from 'lucide-react';
import { cx } from '../../ui/kit';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukGorusmeKaydet, koclukGorusmeSil, koclukUyariGeriAl } from '../../../services/koclukService';
import {
  bugunYmd, gorusmeHatasi, gunYazisi, kisaAd, kisaTarih, uyariAciklamasi,
  GORUSME_KARAR_EN_COK, GORUSME_NOT_EN_COK, GORUSME_TUR_YAZI,
  type KoclukGorusme, type KoclukGorusmeGirdisi, type KoclukGorusmeTuru, type KoclukUyariKapanis,
} from '../../../lib/kocluk';
import { classBtnCls, classCtrlCls, classLabelCls } from '../ogrenciler/ortak';

const TURLER: KoclukGorusmeTuru[] = ['yuz', 'tel', 'cevrim'];
const ILK = 3;

const Baslik: React.FC<{ children: React.ReactNode; sag?: React.ReactNode }> = ({ children, sag }) => (
  <div className="flex items-center justify-between gap-3 mb-1.5 min-h-8">
    <h3 className="ui-eyebrow">{children}</h3>
    {sag}
  </div>
);

const bosGirdi = (): KoclukGorusmeGirdisi => ({ tarih: bugunYmd(), tur: 'yuz', not: '', karar: '', sonraki: '' });

const GorusmeFormu: React.FC<{ grupId: string; ogrenciId: string; ilk: KoclukGorusmeGirdisi; onKapat: () => void; onKaydedildi: () => void }> = ({ grupId, ogrenciId, ilk, onKapat, onKaydedildi }) => {
  const [g, setG] = useState<KoclukGorusmeGirdisi>(ilk);
  const [hata, setHata] = useState<string | null>(null);
  const [bekle, setBekle] = useState(false);
  const bugun = bugunYmd();
  const set = <K extends keyof KoclukGorusmeGirdisi>(k: K, v: KoclukGorusmeGirdisi[K]) => setG((x) => ({ ...x, [k]: v }));

  const kaydet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bekle) return;
    const h = gorusmeHatasi(g, bugun);
    setHata(h);
    if (h) return;
    setBekle(true);
    try {
      await koclukGorusmeKaydet(grupId, ogrenciId, g);
      basariBildir(g.id ? 'Görüşme düzeltildi' : 'Görüşme kaydedildi');
      onKaydedildi();
    } catch (err: any) {
      setHata(err?.message || 'Görüşme kaydedilemedi.');
    } finally {
      setBekle(false);
    }
  };

  return (
    <form onSubmit={kaydet} className="mb-2 rounded-xl border border-brand/30 bg-brand-soft/40 p-2.5 space-y-2.5" id="kocluk-gorusme-form">
      {hata && (
        <div role="alert" className="p-2 bg-danger-soft rounded-lg text-xs font-semibold text-danger-fg">
          {hata}
        </div>
      )}
      <div className="grid gap-2.5 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <div>
          <label htmlFor="kocluk-gorusme-tarih" className={classLabelCls}>
            Tarih
          </label>
          <input id="kocluk-gorusme-tarih" type="date" className={classCtrlCls} value={g.tarih} max={bugun} disabled={bekle} onChange={(e) => set('tarih', e.target.value)} />
        </div>
        <div>
          <p className={classLabelCls} id="kocluk-gorusme-tur">
            Tür
          </p>
          <div className="ui-seg w-full" role="group" aria-labelledby="kocluk-gorusme-tur">
            {TURLER.map((t) => (
              <button key={t} type="button" className="ui-seg-btn flex-1 px-1" aria-pressed={g.tur === t} disabled={bekle} onClick={() => set('tur', t)}>
                {GORUSME_TUR_YAZI[t]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div>
        <label htmlFor="kocluk-gorusme-not" className={classLabelCls}>
          Görüşme notu <span className="font-normal text-muted">(yalnız koç, müdür ve rehberlik görür)</span>
        </label>
        <textarea
          id="kocluk-gorusme-not"
          className="ui-input w-full resize-none text-sm"
          rows={3}
          value={g.not}
          maxLength={GORUSME_NOT_EN_COK}
          disabled={bekle}
          onChange={(e) => set('not', e.target.value)}
          placeholder="Örn. Matematikte çalışma düzeni konuşuldu, deneme kaygısı var."
        />
      </div>
      <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <div>
          <label htmlFor="kocluk-gorusme-karar" className={classLabelCls}>
            Alınan karar <span className="font-normal text-muted">(öğrenci de görür)</span>
          </label>
          <input
            id="kocluk-gorusme-karar"
            className={classCtrlCls}
            value={g.karar}
            maxLength={GORUSME_KARAR_EN_COK}
            disabled={bekle}
            onChange={(e) => set('karar', e.target.value)}
            placeholder="Örn. Her gün 40 matematik sorusu"
            autoComplete="off"
          />
        </div>
        <div>
          <label htmlFor="kocluk-gorusme-sonraki" className={classLabelCls}>
            Sonraki görüşme
          </label>
          <input id="kocluk-gorusme-sonraki" type="date" className={classCtrlCls} value={g.sonraki} min={g.tarih || bugun} disabled={bekle} onChange={(e) => set('sonraki', e.target.value)} />
        </div>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={onKapat} disabled={bekle} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-24">
          Vazgeç
        </button>
        <button type="submit" disabled={bekle} className="ui-btn ui-btn-sm ui-btn-primary h-8 w-24">
          {bekle ? 'Kaydediliyor' : 'Kaydet'}
        </button>
      </div>
    </form>
  );
};

export const GorusmelerBolumu: React.FC<{ grupId: string; ogrenciId: string; liste: KoclukGorusme[]; yazabilir: boolean; onDegisti: () => void }> = ({ grupId, ogrenciId, liste, yazabilir, onDegisti }) => {
  const [form, setForm] = useState<KoclukGorusmeGirdisi | null>(null);
  const [hepsi, setHepsi] = useState(false);
  const bugun = bugunYmd();
  const gorunen = hepsi ? liste : liste.slice(0, ILK);
  // sonraki görüşme: en yeni kayıttaki tarih (sonra görüşme yapıldıysa o kayıt zaten en üstte)
  const sonraki = liste[0]?.sonraki || null;

  const sil = async (g: KoclukGorusme) => {
    const tamam = await appConfirm({ title: 'Görüşme silinsin mi?', message: `${kisaTarih(g.tarih)} tarihli görüşme kaydı silinir.`, confirmText: 'Sil', danger: true });
    if (!tamam) return;
    try {
      await koclukGorusmeSil(g.id);
      basariBildir('Görüşme silindi');
      onDegisti();
    } catch (e: any) {
      hataBildir('Görüşme silinemedi', e?.message);
    }
  };

  return (
    <section aria-label="Görüşmeler">
      <Baslik
        sag={
          yazabilir && !form ? (
            <button type="button" id="kocluk-gorusme-ekle" onClick={() => setForm(bosGirdi())} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28">
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden /> Görüşme ekle
            </button>
          ) : null
        }
      >
        Görüşmeler
      </Baslik>

      {form && (
        <GorusmeFormu
          key={form.id || 'yeni'}
          grupId={grupId}
          ogrenciId={ogrenciId}
          ilk={form}
          onKapat={() => setForm(null)}
          onKaydedildi={() => {
            setForm(null);
            onDegisti();
          }}
        />
      )}

      {sonraki && (
        <p className={cx('mb-1.5 text-xs font-semibold', sonraki < bugun ? 'text-warning-fg' : 'text-fg-2')}>
          Sonraki görüşme: {kisaTarih(sonraki)}
          {sonraki < bugun ? ' · gecikti' : sonraki === bugun ? ' · bugün' : ''}
        </p>
      )}

      {liste.length === 0 ? (
        !form && <p className="text-xs text-muted">{yazabilir ? 'Henüz görüşme yazılmadı.' : 'Görüşme kaydı yok.'}</p>
      ) : (
        <>
          <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
            {gorunen.map((g) => (
              <li key={g.id} className="px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-fg">
                      {kisaTarih(g.tarih)} <span className="font-normal text-muted">· {GORUSME_TUR_YAZI[g.tur] || g.tur}</span>
                    </span>
                    {!g.benim && <span className="block text-muted truncate">{kisaAd(g.koc)}</span>}
                  </span>
                  {g.benim && yazabilir && (
                    <>
                      <button
                        type="button"
                        className="ui-btn-mini"
                        onClick={() => setForm({ id: g.id, tarih: g.tarih, tur: g.tur, not: g.not || '', karar: g.karar || '', sonraki: g.sonraki || '' })}
                        aria-label="Görüşmeyi düzelt"
                        title="Düzelt"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden />
                      </button>
                      <button type="button" className="ui-btn-mini ui-btn-mini-danger" onClick={() => void sil(g)} aria-label="Görüşmeyi sil" title="Sil">
                        <Trash2 className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    </>
                  )}
                </div>
                {g.karar && (
                  <p className="mt-1 text-fg-2 break-words">
                    <span className="font-semibold text-fg">Karar:</span> {g.karar}
                  </p>
                )}
                {g.not && <p className="mt-1.5 text-fg-2 bg-surface-2 rounded-lg px-2.5 py-1.5 whitespace-pre-line break-words">{g.not}</p>}
              </li>
            ))}
          </ul>
          {liste.length > ILK && (
            <button type="button" className="ui-link-yazi mt-1.5 text-xs font-semibold" onClick={() => setHepsi((x) => !x)}>
              {hepsi ? 'Daha az göster' : `Tümünü göster (${liste.length})`}
            </button>
          )}
        </>
      )}
    </section>
  );
};

export const KapanislarBolumu: React.FC<{ liste: KoclukUyariKapanis[]; onDegisti: () => void }> = ({ liste, onDegisti }) => {
  const [bekle, setBekle] = useState<string | null>(null);
  if (!liste.length) return null;
  const geriAl = async (k: KoclukUyariKapanis) => {
    setBekle(k.id);
    try {
      await koclukUyariGeriAl(k.id);
      basariBildir('Uyarı yeniden açıldı');
      onDegisti();
    } catch (e: any) {
      hataBildir('Geri alınamadı', e?.message);
    } finally {
      setBekle(null);
    }
  };
  return (
    <section aria-label="Kapatılan uyarılar">
      <Baslik>Kapatılan uyarılar · son 90 gün</Baslik>
      <ul className="divide-y divide-line rounded-xl border border-line overflow-hidden">
        {liste.map((k) => (
          <li key={k.id} className="px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-fg truncate" title={uyariAciklamasi(k.uyari)}>
                  {uyariAciklamasi(k.uyari)}
                </span>
                <span className="block text-muted truncate">
                  {kisaAd(k.kapatan)} · {gunYazisi(k.at)}
                </span>
              </span>
              {k.benim && (
                <button type="button" className="ui-btn-mini" disabled={bekle === k.id} onClick={() => void geriAl(k)} aria-label="Kapatmayı geri al" title="Geri al">
                  <Undo2 className="w-3.5 h-3.5" aria-hidden />
                </button>
              )}
            </div>
            <p className="mt-1 text-fg-2 break-words">{k.sonuc}</p>
          </li>
        ))}
      </ul>
    </section>
  );
};
