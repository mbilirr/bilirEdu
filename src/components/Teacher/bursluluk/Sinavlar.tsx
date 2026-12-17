// ============================================================================
// Aşama 753: SINAVLAR — kurum sınavı ve İOKBS takip kartları (taslak v1, ekran 1).
//  Kural kontrolü yalnız uyarıdır (MEB 21.11.2024 yazısı); kaydı engellemez.
// ============================================================================
import React, { Suspense, useState } from 'react';
import { AlertTriangle, Archive, Check, GraduationCap, Pencil, Plus, Send, Trash2, Undo2 } from 'lucide-react';
import { EmptyState, cx } from '../../ui/kit';
import { MoreMenu } from '../../ui/MoreMenu';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { lazyNamed } from '../../../lib/lazyLoad';
import { kuralKontrol } from '../../../lib/bursluluk/kurallar';
import { DURUM_AD, tarihYaz, type BursDurum, type BursSinav, type BursSinavTur } from '../../../lib/bursluluk/tipler';
import { bursSinavDurum, bursSinavSil } from '../../../services/burslulukService';

const SinavPenceresi = lazyNamed(() => import('./SinavPenceresi'), 'SinavPenceresi');

const DURUM_TON: Record<BursDurum, string> = {
  taslak: 'ui-chip-neutral',
  yayinda: 'ui-chip-success',
  degerlendirildi: 'ui-chip-info',
  kapandi: 'ui-chip-neutral',
};

const IOKBS_ADIM: Array<{ k: keyof NonNullable<BursSinav['iokbs']>; ad: string }> = [
  { k: 'basvuru_bas', ad: 'Başvuru başlar' },
  { k: 'basvuru_bit', ad: 'Başvuru biter' },
  { k: 'okul_onay', ad: 'Okul komisyonu onayı' },
  { k: 'sinav', ad: 'Sınav' },
  { k: 'sonuc', ad: 'Sonuç' },
];

const Sayi: React.FC<{ n: number; ad: string }> = ({ n, ad }) => (
  <div>
    <div className="text-lg font-semibold text-fg tabular-nums">{n}</div>
    <div className="text-xs text-muted">{ad}</div>
  </div>
);

export const Sinavlar: React.FC<{ liste: BursSinav[]; yenile: () => Promise<void> | void; onAc: (id: string, sekme: 'adaylar' | 'salonlar') => void }> = ({
  liste,
  yenile,
  onAc,
}) => {
  const [pencere, setPencere] = useState<{ sinav: BursSinav | null; tur: BursSinavTur } | null>(null);
  const [mesgul, setMesgul] = useState<string | null>(null);

  const durum = async (s: BursSinav, d: BursDurum) => {
    setMesgul(s.id);
    try {
      await bursSinavDurum(s.id, d);
      basariBildir(`Sınav: ${DURUM_AD[d]}`);
      await yenile();
    } catch (e) {
      hataBildir('Durum değiştirilemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(null);
    }
  };
  const sil = async (s: BursSinav) => {
    const evet = await appConfirm({ title: 'Sınav silinsin mi?', message: `"${s.ad}" silinir. Adayı olan sınav silinmez; kapatılabilir.`, confirmText: 'Sil', danger: true });
    if (!evet) return;
    setMesgul(s.id);
    try {
      await bursSinavSil(s.id);
      basariBildir('Sınav silindi');
      await yenile();
    } catch (e) {
      hataBildir('Silinemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(null);
    }
  };

  const ustSatir = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere({ sinav: null, tur: 'iokbs' })}>
        <Plus className="w-3.5 h-3.5" aria-hidden /> İOKBS takibi
      </button>
      <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere({ sinav: null, tur: 'kurum' })}>
        <Plus className="w-3.5 h-3.5" aria-hidden /> Yeni sınav
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      {liste.length > 0 && ustSatir}
      {!liste.length ? (
        <div className="ui-card">
          <EmptyState
            icon={GraduationCap}
            title="Henüz bursluluk sınavı yok"
            description="Kurumunuzun bursluluk sınavını tanımlayın ya da öğrencilerinizin MEB İOKBS sürecini takip etmek için bir kayıt açın."
            action={ustSatir}
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {liste.map((s) => {
            const kurallar = kuralKontrol(s);
            const menu = [
              { label: 'Yayımla', icon: Send, onClick: () => void durum(s, 'yayinda'), show: s.durum === 'taslak' && s.tur === 'kurum' },
              { label: 'Taslağa al', icon: Undo2, onClick: () => void durum(s, 'taslak'), show: s.durum === 'yayinda' },
              { label: 'Kapat', icon: Archive, onClick: () => void durum(s, 'kapandi'), show: s.durum !== 'kapandi' },
              { label: 'Yeniden aç', icon: Undo2, onClick: () => void durum(s, 'taslak'), show: s.durum === 'kapandi' },
              { label: 'Sil', icon: Trash2, danger: true, onClick: () => void sil(s), show: s.sayi.aday === 0 && s.sayi.iokbs === 0 },
            ];
            return (
              <article key={s.id} className={cx('ui-card ui-card-pad space-y-3', mesgul === s.id && 'opacity-60')} aria-busy={mesgul === s.id}>
                <div className="flex items-center justify-between gap-2">
                  <span className="ui-eyebrow">{s.tur === 'kurum' ? 'Kurum sınavı' : 'MEB · İOKBS takibi'}</span>
                  <span className={cx('ui-chip', DURUM_TON[s.durum])}>{DURUM_AD[s.durum]}</span>
                </div>
                <div>
                  <h2 className="text-base font-semibold text-fg">{s.ad}</h2>
                  <p className="text-xs text-muted mt-0.5">
                    {s.tur === 'kurum'
                      ? [tarihYaz(s.tarih) || 'Tarih girilmedi', s.saat?.slice(0, 5), s.sure_dk ? `${s.sure_dk} dk` : '', s.duzeyler.length ? `${s.duzeyler.join(', ')}. sınıf` : '']
                          .filter(Boolean)
                          .join(' · ')
                      : `${s.yil} · tarihleri idare girer; giriş belgesini okul MEB'den alır`}
                  </p>
                </div>
                {s.tur === 'kurum' ? (
                  <>
                    <div className="grid grid-cols-4 gap-2">
                      <Sayi n={s.sayi.aday} ad="Aday" />
                      <Sayi n={s.sayi.kurum} ad="Kurum öğr." />
                      <Sayi n={s.sayi.salon} ad="Salon" />
                      <Sayi n={s.sayi.yerlesen} ad="Yerleşen" />
                    </div>
                    {kurallar.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="ui-eyebrow">Kural kontrolü</p>
                        <ul className="space-y-1">
                          {kurallar.map((k) => (
                            <li
                              key={k.metin}
                              className={cx(
                                'flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs',
                                k.tur === 'tamam' ? 'bg-success-soft text-success-fg' : 'bg-warning-soft text-warning-fg',
                              )}
                            >
                              {k.tur === 'tamam' ? <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden /> : <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />}
                              <span>{k.metin}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <ol className="space-y-1">
                    {IOKBS_ADIM.map((a, i) => (
                      <li key={a.k} className="flex items-center gap-2 text-xs text-fg-2">
                        <span className="ui-chip ui-chip-neutral tabular-nums">{i + 1}</span>
                        <span>{a.ad}</span>
                        <span className="ml-auto text-muted tabular-nums">{tarihYaz(s.iokbs?.[a.k], false) || 'girilmedi'}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {s.tur === 'kurum' && (
                    <>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => onAc(s.id, 'adaylar')}>
                        Adaylar
                      </button>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => onAc(s.id, 'salonlar')}>
                        Salonlar
                      </button>
                    </>
                  )}
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => setPencere({ sinav: s, tur: s.tur })}>
                    <Pencil className="w-3.5 h-3.5" aria-hidden /> Düzenle
                  </button>
                  <MoreMenu items={menu} ariaLabel={`${s.ad}: diğer işlemler`} sheetTitle={s.ad} />
                </div>
              </article>
            );
          })}
        </div>
      )}
      {pencere && (
        <Suspense fallback={null}>
          <SinavPenceresi
            sinav={pencere.sinav}
            tur={pencere.tur}
            onClose={() => setPencere(null)}
            onKaydedildi={async () => {
              setPencere(null);
              await yenile();
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
