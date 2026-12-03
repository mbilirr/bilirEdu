// Aşama 490: Koçluk grubu sayfası (ilk sürüm): üst bilgi, düzey özeti, uyarı sayısı ve üye listesi (ekle / çıkar).
// Gelişim eğrisi, öğrenci tablosu, zayıf kazanımlar ve uyarı ayrıntısı Aşama 491'de aynı sayfaya eklenir.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Minus, Pencil, UserMinus, UserPlus, Users } from 'lucide-react';
import { EmptyState, PageHeader, Panel, cx } from '../../ui/kit';
import { IskeletListe, YuklemeHatasi } from '../../ui/Durum';
import { ShowMoreBar, usePagedList } from '../../../lib/listPaging';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukUyeCikar, koclukUyeListesi } from '../../../services/koclukService';
import { bas, duzeyOzetleri, duzeylerYazisi, farkYaz, farkYonu, kisaAd, netYaz, type KoclukGrup, type KoclukUye } from '../../../lib/kocluk';
import { UyeEklePenceresi } from './UyeEklePenceresi';

const Ozet: React.FC<{ e: string; children: React.ReactNode; alt?: React.ReactNode }> = ({ e, children, alt }) => (
  <div className="ui-card ui-card-pad flex flex-col min-w-0">
    <div className="ui-eyebrow truncate">{e}</div>
    <div className="mt-1 text-2xl font-bold tabular-nums text-fg tracking-tight">{children}</div>
    {alt && <div className="mt-auto pt-1 text-xs text-muted min-w-0">{alt}</div>}
  </div>
);

export const GrupSayfasi: React.FC<{ grup: KoclukGrup; duzenleyebilir: boolean; onGeri: () => void; onDuzenle: () => void; onDegisti: () => void }> = ({ grup, duzenleyebilir, onGeri, onDuzenle, onDegisti }) => {
  const [uyeler, setUyeler] = useState<KoclukUye[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [ekle, setEkle] = useState(false);
  const istek = useRef(0);
  const yazar = duzenleyebilir && !grup.arsiv_at;

  const yukle = useCallback(async () => {
    const no = ++istek.current;
    setHata(null);
    try {
      const l = await koclukUyeListesi(grup.id);
      if (no === istek.current) setUyeler(l);
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Üyeler okunamadı.');
    }
  }, [grup.id]);
  useEffect(() => {
    void yukle();
  }, [yukle]);

  const sirali = useMemo(() => [...(uyeler || [])].sort((a, b) => (a.duzey ?? 99) - (b.duzey ?? 99) || (a.sinif || '').localeCompare(b.sinif || '', 'tr') || a.ad.localeCompare(b.ad, 'tr')), [uyeler]);
  const sayfa = usePagedList(sirali, grup.id);
  const duzeyler = duzeyOzetleri(grup);

  const cikar = async (u: KoclukUye) => {
    const tamam = await appConfirm({ title: 'Gruptan çıkarılsın mı?', message: `${u.ad} gruptan çıkarılır; geçmiş deneme sonuçları ve öğrencinin kendi kayıtları silinmez.`, confirmText: 'Çıkar', danger: true });
    if (!tamam) return;
    try {
      await koclukUyeCikar(grup.id, u.id);
      basariBildir('Öğrenci gruptan çıkarıldı');
      void yukle();
      onDegisti();
    } catch (e: any) {
      hataBildir('Öğrenci çıkarılamadı', e?.message);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Users}
        tone="brand"
        ust={
          <button type="button" onClick={onGeri} className="ui-link ui-link-muted inline-flex items-center gap-1" id="kocluk-geri">
            <ArrowLeft className="w-3 h-3" aria-hidden /> Koçluk grupları
          </button>
        }
        title={grup.ad}
        description={[duzeylerYazisi(duzeyler.map((d) => d.duzey)), `${grup.uye_sayisi} öğrenci`, grup.koc_ad ? `Koç: ${kisaAd(grup.koc_ad)}` : '', grup.arsiv_at ? 'Arşivde' : ''].filter(Boolean).join(' · ')}
        actions={
          duzenleyebilir ? (
            <>
              <button type="button" id="kocluk-duzenle" onClick={onDuzenle} className="ui-btn ui-btn-sm ui-btn-secondary h-8 w-28">
                <Pencil className="w-3.5 h-3.5" aria-hidden /> Düzenle
              </button>
              {yazar && (
                <button type="button" id="kocluk-uye-ekle" onClick={() => setEkle(true)} className="ui-btn ui-btn-sm ui-btn-primary h-8 w-28">
                  <UserPlus className="w-3.5 h-3.5" aria-hidden /> Üye ekle
                </button>
              )}
            </>
          ) : null
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {duzeyler.length === 0 ? (
          <Ozet e="Grup ortalaması" alt="Yayımlanmış deneme sonucu yok">–</Ozet>
        ) : (
          duzeyler.slice(0, 3).map((d) => {
            const y = farkYonu(d.fark);
            const Ikon = y === 'yukari' ? ArrowUp : y === 'asagi' ? ArrowDown : Minus;
            return (
              <Ozet
                key={d.duzey}
                e={`${d.duzey}. sınıf ortalaması`}
                alt={
                  <span className={cx('inline-flex items-center gap-1', y === 'yukari' && 'text-success-fg', y === 'asagi' && 'text-danger-fg')}>
                    {y !== 'yok' && <Ikon className="w-3 h-3" aria-hidden />}
                    {y === 'yok' ? `${d.n} öğrenci` : `${farkYaz(d.fark)} · ${d.n} öğrenci`}
                  </span>
                }
              >
                {netYaz(d.son_ort)}
                <span className="text-xs font-normal text-muted"> net</span>
              </Ozet>
            );
          })
        )}
        <Ozet e="Dikkat" alt={grup.uyari_sayisi ? 'en az bir uyarı var' : 'Uyarı yok'}>
          <span className={grup.uyari_sayisi ? 'text-warning-fg' : undefined}>{grup.uyari_sayisi}</span>
          <span className="text-xs font-normal text-muted"> öğrenci</span>
        </Ozet>
      </div>
      <p className="text-xs text-muted">Net karşılaştırmaları yalnız aynı sınıf düzeyinde yapılır; yalnız yayımlanmış denemeler sayılır.</p>

      <Panel title="Öğrenciler" icon={Users} actions={<span className="text-xs text-muted tabular-nums">{uyeler ? `${uyeler.length} kişi` : ''}</span>} padded={false}>
        {hata ? (
          <div className="p-4">
            <YuklemeHatasi mesaj={hata} onTekrar={yukle} />
          </div>
        ) : !uyeler ? (
          <div className="p-4">
            <IskeletListe satir={5} />
          </div>
        ) : sirali.length === 0 ? (
          <EmptyState icon={Users} title="Grupta öğrenci yok" description={yazar ? 'Farklı sınıflardan öğrenci ekleyerek başlayın.' : undefined} action={yazar ? <button type="button" onClick={() => setEkle(true)} className="ui-btn ui-btn-sm ui-btn-primary h-8 w-28"><UserPlus className="w-3.5 h-3.5" aria-hidden /> Üye ekle</button> : undefined} />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {sayfa.visible.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="grid place-items-center w-8 h-8 rounded-full bg-surface-2 text-xs font-semibold text-fg-2 shrink-0" aria-hidden>
                    {bas(u.ad)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg truncate" title={u.ad}>{u.ad}</span>
                    <span className="block text-xs text-muted truncate">{[u.sinif, u.no ? `No ${u.no}` : ''].filter(Boolean).join(' · ')}</span>
                  </span>
                  {yazar && (
                    <button type="button" className="ui-btn-mini ui-btn-mini-danger" onClick={() => void cikar(u)} aria-label={`${u.ad} gruptan çıkar`} title="Gruptan çıkar">
                      <UserMinus className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <ShowMoreBar remaining={sayfa.remaining} total={sayfa.total} shown={sayfa.visible.length} onMore={sayfa.showMore} onAll={sayfa.showAll} id="kocluk-uye-daha" />
          </>
        )}
      </Panel>

      <UyeEklePenceresi
        acik={ekle}
        grupId={grup.id}
        uyeSayisi={uyeler?.length ?? grup.uye_sayisi}
        onKapat={() => setEkle(false)}
        onEklendi={() => {
          setEkle(false);
          void yukle();
          onDegisti();
        }}
      />
    </div>
  );
};
export default GrupSayfasi;
