// ============================================================================
// Aşama 409: VELİ İLETİŞİMİ › SIZE YÖNLENDİRİLENLER (idare: "İdareye", rehberlik: "Rehberliğe" yönlendirilen notlar).
//  Rehberlik yalnız kendisine yönlendirileni görür; bu süzgeç veritabanındadır (sql/409 veli_yonlendirilenler + 408 RLS).
//  "Görüldü": notu yazan öğretmen kendi listesinde "(görüldü)" görür. Canlı: 'veli_kurum' sinyali + sekmeye dönüş.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, FileDown, Inbox } from 'lucide-react';
import { dataService } from '../../../services/dataService';
import { EmptyState, Segmented } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { hataBildir } from '../../../lib/bildirim';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { kayitZamani, type Yonlendirilen } from '../../../lib/veliArama';
import { veliNumaraListesi, veliYonlendirilenler, veliYonlendirmeGoruldu, veliYonlendirmeYanitla, type NumaraHatali } from '../../../services/veliIletisimService';
import { basariBildir } from '../../../lib/bildirim';

const TABLOLAR = ['veli_kurum'] as const;
const HEDEF_AD = { idare: 'İdareye', rehberlik: 'Rehberliğe' } as const;

export const Yonlendirilenler: React.FC = () => {
  const surum = useTabloSurumu(TABLOLAR);
  const [liste, setListe] = useState<Yonlendirilen[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [suzgec, setSuzgec] = useState<'yeni' | 'hepsi' | null>(null);
  const [mesgul, setMesgul] = useState(false);
  // Aşama 475: aktarılan nota kısa yanıt + numarası güncellenmesi gereken veliler
  const [yanitAcik, setYanitAcik] = useState<string | null>(null);
  const [yanit, setYanit] = useState('');
  const [numaralar, setNumaralar] = useState<NumaraHatali[]>([]);
  const oku = useCallback(() => {
    veliYonlendirilenler()
      .then((l) => (setListe(l), setHata(null)))
      .catch((e) => setHata(e instanceof Error ? e.message : 'Okunamadı.'));
    veliNumaraListesi().then(setNumaralar);
  }, []);
  const yanitla = async (id: string) => {
    if (!yanit.trim()) return;
    setMesgul(true);
    try {
      await veliYonlendirmeYanitla(id, yanit.trim());
      basariBildir('Yanıt kaydedildi', 'Notu yazan öğretmen görür.');
      setYanitAcik(null);
      setYanit('');
      oku();
    } catch (e) {
      hataBildir('Yanıt kaydedilemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(false);
    }
  };
  useEffect(() => {
    oku();
  }, [oku, surum]);
  useEffect(() => {
    const g = () => document.visibilityState === 'visible' && oku();
    document.addEventListener('visibilitychange', g);
    return () => document.removeEventListener('visibilitychange', g);
  }, [oku]);

  const yeniler = useMemo(() => (liste || []).filter((y) => !y.goruldu), [liste]);
  const ikiHedef = useMemo(() => new Set((liste || []).map((y) => y.hedef)).size > 1, [liste]);
  const gorunenSuzgec = suzgec || (yeniler.length ? 'yeni' : 'hepsi');
  const gorunen = gorunenSuzgec === 'yeni' ? yeniler : liste || [];

  const goruldu = async (ids: string[]) => {
    setMesgul(true);
    try {
      await veliYonlendirmeGoruldu(ids);
      const simdi = new Date().toISOString();
      setListe((l) => (l || []).map((y) => (ids.includes(y.id) ? { ...y, goruldu: true, goruldu_at: simdi } : y)));
    } catch (e) {
      hataBildir('İşaretlenemedi', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(false);
    }
  };

  const pdf = async () => {
    try {
      const r = await import('../../../lib/veliRapor');
      await r.yonlendirilenPdf(
        gorunen.map((y) => ({
          ogrenci: y.ogrenci.ad,
          sinif: y.ogrenci.sinif,
          kaynak: y.gorusme.kaynak === 'toplanti' ? 'Toplantı' : 'Aylık arama',
          ogretmen: y.gorusme.ogretmen_ad || '',
          gorusulen: y.gorusme.gorusulen,
          notu: y.gorusme.notu,
          zaman: kayitZamani(y.created_at),
        })),
        dataService.getMyKurum().kurumName || ''
      );
    } catch (e) {
      hataBildir('PDF hazırlanamadı', e instanceof Error ? e.message : undefined);
    }
  };

  if (hata && !liste) return <YuklemeHatasi mesaj={hata} onTekrar={oku} />;
  if (!liste) return <Yukleniyor metin="Yönlendirilen notlar yükleniyor…" />;

  return (
    <div className="space-y-4">
      {/* Aşama 475: öğretmenlerin "numara hatalı" bildirdiği veliler (numara güncellenince kendiliğinden düşer) */}
      {numaralar.length > 0 && (
        <div className="ui-card ui-card-pad" id="veli-numara-guncelle">
          <p className="text-sm font-semibold text-fg">Numarası güncellenmeli · {numaralar.length}</p>
          <p className="text-2xs text-muted mt-0.5">Öğretmen aradığında numara hatalı / kullanılmıyor çıktı. Öğrenci kaydında veli numarasını düzeltince listeden düşer.</p>
          <ul className="mt-2 divide-y divide-line">
            {numaralar.slice(0, 50).map((n) => (
              <li key={`${n.student_id}-${n.yakinlik}`} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                <b className="text-fg">{n.ogrenci}</b>
                <span className="text-muted tabular-nums">
                  {n.sinif} · No {n.no}
                </span>
                <span className="ui-chip ui-chip-danger">{n.yakinlik}</span>
                <span className="text-2xs text-muted ml-auto">
                  {n.ogretmen} · {kayitZamani(n.at)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          size="sm"
          value={gorunenSuzgec}
          onChange={setSuzgec}
          items={[
            { value: 'yeni', label: `Yeni ${yeniler.length}` },
            { value: 'hepsi', label: `Hepsi ${liste.length}` },
          ]}
        />
        {yeniler.length > 1 && (
          <button type="button" className="ui-link sm:ml-auto" disabled={mesgul} onClick={() => void goruldu(yeniler.map((y) => y.id))}>
            Hepsini görüldü işaretle
          </button>
        )}
        {/* Aşama 413: ekrandaki liste PDF (sunucu zaten yalnız size yönlendirilenleri verir) */}
        {gorunen.length > 0 && (
          <button type="button" className={`ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 ${yeniler.length > 1 ? '' : 'sm:ml-auto'}`} onClick={() => void pdf()}>
            <FileDown className="w-3.5 h-3.5" aria-hidden />
            PDF
          </button>
        )}
      </div>
      {gorunen.length === 0 ? (
        <div className="ui-card">
          <EmptyState
            icon={gorunenSuzgec === 'yeni' ? Check : Inbox}
            title={gorunenSuzgec === 'yeni' ? 'Yeni yönlendirilen not yok' : 'Son 90 günde size yönlendirilen not yok'}
            description="Öğretmen bir veli görüşmesini size yönlendirince burada görünür."
          />
        </div>
      ) : (
        <ul className="grid gap-3">
          {gorunen.map((y) => {
            const g = y.gorusme;
            return (
              <li key={y.id} className={`ui-card ui-card-pad ${y.goruldu ? '' : 'border-brand/40'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-sm text-fg">{y.ogrenci.ad}</b>
                  <span className="text-2xs text-muted tabular-nums">
                    {y.ogrenci.sinif} · No {y.ogrenci.no}
                  </span>
                  {ikiHedef && <span className="ui-chip ui-chip-brand">{HEDEF_AD[y.hedef]}</span>}
                  {!y.goruldu && <span className="ui-chip ui-chip-danger">Yeni</span>}
                </div>
                <p className="text-2xs text-muted mt-1">
                  {g.ogretmen_ad || 'Öğretmen'} · {g.gorusulen ? `${g.gorusulen} ile görüştü` : 'görüşülemedi'} · {kayitZamani(g.created_at)}
                </p>
                {g.notu ? <p className="text-sm text-fg-2 mt-2 whitespace-pre-line break-words">{g.notu}</p> : <p className="text-xs text-muted mt-2">Not yazılmamış.</p>}
                {/* Aşama 475: verilen yanıt ya da yanıt kutusu */}
                {(() => {
                  const yy = g.yonlendirme.find((h) => h.hedef === y.hedef);
                  if (yy?.yanit)
                    return (
                      <p className="text-xs text-fg-2 mt-2 rounded-lg bg-surface-2 px-2.5 py-1.5">
                        <b className="font-semibold">Yanıt{yy.yanitlayan ? ` (${yy.yanitlayan})` : ''}:</b> {yy.yanit}
                      </p>
                    );
                  if (yanitAcik !== y.id) return null;
                  return (
                    <div className="mt-2 space-y-2">
                      <textarea
                        className="ui-field min-h-16 resize-y text-sm"
                        value={yanit}
                        maxLength={500}
                        onChange={(e) => setYanit(e.target.value)}
                        placeholder="Ne yapıldı? Ör. veliyle görüşme ayarlandı"
                        aria-label="Öğretmene yanıt"
                      />
                      <div className="flex gap-2">
                        <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24" disabled={mesgul || !yanit.trim()} onClick={() => void yanitla(y.id)}>
                          Gönder
                        </button>
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" disabled={mesgul} onClick={() => (setYanitAcik(null), setYanit(''))}>
                          Vazgeç
                        </button>
                      </div>
                    </div>
                  );
                })()}
                <div className="flex items-center gap-2 mt-3">
                  {!g.yonlendirme.find((h) => h.hedef === y.hedef)?.yanit && yanitAcik !== y.id && (
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24" disabled={mesgul} onClick={() => (setYanitAcik(y.id), setYanit(''))}>
                      Yanıtla
                    </button>
                  )}
                  {y.goruldu ? (
                    <span className="text-2xs text-muted">
                      Görüldü{y.goren_ad ? ` · ${y.goren_ad}` : ''}
                      {y.goruldu_at ? ` · ${kayitZamani(y.goruldu_at)}` : ''}
                    </span>
                  ) : (
                    <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24" disabled={mesgul} onClick={() => void goruldu([y.id])}>
                      Görüldü
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default Yonlendirilenler;
