// ============================================================================
// Aşama 642: ÖĞRENCİNİN OYUNLAR EKRANI (taslak taslaklar/oyunlar/oyunlar-v1, Mustafa onaylı)
// Sol menüdeki "Oyunlar" artık bu ekranı açar (eskiden yalnız Kendin oyna açıktı ve doğrudan onu açıyordu):
//   • Seni bekleyen: oynanabilir bütün oyunlar (ana sayfa kartı en çok 4 gösterir), kalan süre ve "Oyna / Devam et"
//   • Turnuva şeridi (yalnız kendi sırası; başkasının adı yok — kural 21)
//   • Kendin oyna ve Gelişimim (mevcut pencere; Gelişimim kendi sekmesiyle açılır)
//   • Oynadıklarım: bitirdiği ve süresi dolan oyunlar (sunucunun verdiği son 7 gün; puan ve doğru sayısı)
// Veri ana sayfayla aynı kaynaktan (ogrenciOyunlari, api 'oyun-ogrenci'); ayrı istek atılmaz, sunucu değişmedi.
// Sınıf sıralaması yok. Ana sayfadaki "Bana gelenler › Oyun" sekmesi aynen kalır.
// ============================================================================
import React from 'react';
import { BarChart3, Gamepad2, Play, Trophy } from 'lucide-react';
import { EmptyState, cx } from '../../ui/kit';
import { Button } from '../../ui/Button';
import { MOD_AD, birimAd, birimDan } from '../../../services/oyunOturumService';
import type { OgrenciOyun, OgrenciOyunlari } from '../../../services/oyunOgrenciService';
import { MOD_SIMGE } from '../../Teacher/oyunlar/ortak';
import { kalanYazi } from '../../Public/oyun/istek';
import { sonucYazisi } from '../../../lib/oyunOzet'; // Aşama 735

const Baslik: React.FC<{ children: React.ReactNode }> = ({ children }) => <h2 className="ui-eyebrow mb-2.5">{children}</h2>;
const Simge: React.FC<{ mod: OgrenciOyun['mod'] }> = ({ mod }) => (
  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-2" title={MOD_AD[mod]}>
    {React.createElement(MOD_SIMGE[mod], { className: 'w-4 h-4', 'aria-hidden': true })}
  </span>
);

export const OyunlarEkrani: React.FC<{
  veri: OgrenciOyunlari;
  /** oyunSirasi ile sıralanmış liste */
  oyunlar: OgrenciOyun[];
  serbest: boolean;
  adYaz: (ad: string) => string;
  onOyna: (o: OgrenciOyun) => void;
  onKendin: (sekme: 'oyna' | 'gelisim') => void;
}> = ({ veri, oyunlar, serbest, adYaz, onOyna, onKendin }) => {
  const bekleyen = oyunlar.filter((o) => !!o.token);
  const oynadiklarim = oyunlar.filter((o) => !o.token);
  const turnuva = veri.turnuva;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6" id="ogr-oyunlar-ekrani">
      <section aria-label="Seni bekleyen oyunlar">
        <Baslik>Seni bekleyen · {bekleyen.length}</Baslik>
        {bekleyen.length === 0 ? (
          <div className="ui-card ui-card-pad">
            <EmptyState icon={Gamepad2} title={oyunlar.length ? 'Bütün oyunlarını oynadın' : 'Bekleyen oyun yok'} description="Öğretmenin oyun gönderince burada çıkar." />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bekleyen.map((o) => {
              const kalan = kalanYazi(o.bitis);
              return (
                <div key={o.id} className="ui-card flex flex-col gap-3 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Simge mod={o.mod} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-fg">{o.ad}</p>
                      <p className="truncate text-xs text-muted">{[MOD_AD[o.mod], `${o.soruSayisi} ${birimAd(o.mod)}`, o.ogretmen ? adYaz(o.ogretmen) : ''].filter(Boolean).join(' · ')}</p>
                    </div>
                  </div>
                  <p className={cx('text-xs font-semibold', o.deneme ? 'text-warning-fg' : 'text-muted')}>{o.deneme ? 'Yarım kaldı' : ''}{o.deneme && kalan ? ' · ' : ''}{kalan ? `${kalan} kaldı` : ''}</p>
                  <Button className="mt-auto w-full" variant={o.deneme ? 'secondary' : 'primary'} data-yazma onClick={() => onOyna(o)}>
                    {o.deneme ? 'Devam et' : 'Oyna'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {turnuva && (
        <section className="ui-card flex items-center gap-3 p-4" aria-label="Turnuva">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-fg">
            <Trophy className="w-4 h-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-fg">{turnuva.ad}</p>
            <p className="truncate text-xs text-muted">{[`Turnuva · ${turnuva.oyunSayisi} oyun`, `${turnuva.katilan} katılımcı`, turnuva.ogretmen ? adYaz(turnuva.ogretmen) : ''].filter(Boolean).join(' · ')}</p>
          </div>
          <span className="shrink-0 text-right">
            <span className="block text-sm font-bold tabular-nums text-fg">{turnuva.ben ? `${turnuva.ben.sira}. sıra` : '—'}</span>
            <span className="block text-2xs text-muted tabular-nums">{turnuva.ben ? `${turnuva.ben.puan} puan · ${turnuva.ben.oyun}/${turnuva.oyunSayisi} oyun` : 'Oyunları bitirince sıran çıkar'}</span>
          </span>
        </section>
      )}

      {serbest && (
        <section className="grid gap-3 sm:grid-cols-2" aria-label="Kendin oyna">
          <div className="ui-card flex items-center gap-3 p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info-fg">
              <Play className="w-4 h-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-fg">Kendin oyna</p>
              <p className="truncate text-xs text-muted">İstediğin ders ve konudan, okulun soru bankası</p>
            </div>
            <Button variant="secondary" size="sm" data-yazma onClick={() => onKendin('oyna')} id="ogr-oyunlar-kendin">
              Başla
            </Button>
          </div>
          <div className="ui-card flex items-center gap-3 p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info-fg">
              <BarChart3 className="w-4 h-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-fg">Gelişimim</p>
              <p className="truncate text-xs text-muted">Serin, konuların ve rozetlerin</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => onKendin('gelisim')} id="ogr-oyunlar-gelisim">
              Aç
            </Button>
          </div>
        </section>
      )}

      {oynadiklarim.length > 0 && (
        <section aria-label="Oynadıklarım">
          <Baslik>Oynadıklarım · son 7 gün</Baslik>
          <ul className="ui-card divide-y divide-line overflow-hidden">
            {oynadiklarim.map((o) => {
              const d = o.deneme;
              return (
                <li key={o.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Simge mod={o.mod} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-fg">{o.ad}</span>
                    <span className="block truncate text-2xs text-muted">
                      {[MOD_AD[o.mod], d?.durum === 'bitti' ? sonucYazisi(d, birimDan(o.mod)) : 'Bitirilmedi', !o.acik ? 'süresi doldu' : ''].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-fg">{d ? d.puan : '—'}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
};
