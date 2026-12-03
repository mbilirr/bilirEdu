// ============================================================================
// Aşama 431: Haftam › EK ÖNERİ (yapay zekâ, isteğe bağlı) — bir derse soru / etkinlik / deney önerisi.
// Yapay zekâya YALNIZ planın o dersi gider (ders, sınıf, öğrenme çıktısı, dersin adı, hedef, kavramlar, materyal);
// öğrenci, şube, deneme bilgisi gitmez ("Ne gidiyor?" tam metni gösterir). Öğretmen okuyup seçer; seçilenler derse
// "Kendi notlarım" olarak eklenir (yalnız kendisi görür). Sunucu: api/ai.js action haftamOneri.
// ============================================================================
import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Modal, Segmented, cx } from '../../ui/kit';
import { basariBildir } from '../../../lib/bildirim';
import { aiCall, aiHaftamOneri, aiStatus, newAiState, type AiHaftamOneri, type AiProvider } from '../../../lib/aiApi';
import type { Ders, DersPlani } from '../../../lib/dersPlani/okuyucu';
import { dersinCiktisi } from '../../../lib/dersPlani/rehber';
import { haftamEkEkle, type HaftamPlanSatir } from '../../../services/haftamService';
import { BTN } from './parcalar';

type Tur = 'soru' | 'etkinlik' | 'deney';

export const YzOneri: React.FC<{ satir: HaftamPlanSatir; plan: DersPlani; ders: Ders; onClose: () => void; onEklendi: () => void }> = ({ satir, plan, ders, onClose, onEklendi }) => {
  const [ai, setAi] = useState<{ provider: AiProvider; keys: { gemini: boolean; mistral: boolean } } | null | 'yok'>(null);
  const [tur, setTur] = useState<Tur>('soru');
  const [liste, setListe] = useState<Array<AiHaftamOneri & { secili: boolean }> | null>(null);
  const [calisiyor, setCalisiyor] = useState(false);
  const [bekleme, setBekleme] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [gor, setGor] = useState(false);
  const [ekleniyor, setEkleniyor] = useState(false);
  const durdur = useRef(false);

  const cikti = plan.ciktilar.find((c) => c.kod && c.kod === dersinCiktisi(plan, ders)) || plan.ciktilar[0];
  const girdi = {
    tur,
    grade: String(satir.sinif_duzeyi),
    ders: satir.ders,
    dersAd: ders.ad,
    cikti: cikti ? `${cikti.kod ? `${cikti.kod} ` : ''}${cikti.ad}` : '',
    hedef: ders.hedef,
    kavramlar: ders.kavramlar.slice(0, 12),
    materyaller: ders.materyaller.slice(0, 12),
  };
  const gidenMetin = [
    `Ders: ${girdi.ders} · ${girdi.grade}. sınıf`,
    girdi.cikti && `Öğrenme çıktısı: ${girdi.cikti}`,
    `Bu dersin adı: ${girdi.dersAd}`,
    girdi.hedef && `Hedef: ${girdi.hedef}`,
    girdi.kavramlar.length > 0 && `Kavramlar: ${girdi.kavramlar.join(', ')}`,
    girdi.materyaller.length > 0 && `Sınıfta olanlar: ${girdi.materyaller.join(', ')}`,
  ]
    .filter(Boolean)
    .join('\n');

  useEffect(() => {
    let canli = true;
    void aiStatus().then((r) => {
      if (!canli) return;
      if (r.ok && (r.gemini || r.mistral)) setAi({ provider: !r.gemini && r.mistral ? 'mistral' : 'gemini', keys: { gemini: !!r.gemini, mistral: !!r.mistral } });
      else setAi('yok');
    });
    return () => {
      canli = false;
      durdur.current = true;
    };
  }, []);

  const oner = async (t: Tur) => {
    if (!ai || ai === 'yok') return;
    setHata(null);
    setListe(null);
    setCalisiyor(true);
    durdur.current = false;
    try {
      const r = await aiCall(newAiState(ai.provider, true, ai.keys), (p, avoid) => aiHaftamOneri({ ...girdi, tur: t, provider: p, avoid }), {
        stop: () => durdur.current,
        onWait: (w) => setBekleme(w),
      });
      if (durdur.current) return;
      if (!r.ok) {
        setHata(r.error || 'Yapay zekâ öneri veremedi. Biraz sonra tekrar deneyin.');
        return;
      }
      setListe(((r.items || []) as AiHaftamOneri[]).map((x, i) => ({ ...x, secili: i === 0 })));
    } finally {
      if (!durdur.current) {
        setCalisiyor(false);
        setBekleme(null);
      }
    }
  };
  // pencere açılınca ve tür değişince bir kez öner
  useEffect(() => {
    if (ai && ai !== 'yok') void oner(tur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ai, tur]);

  const secili = (liste || []).filter((x) => x.secili);
  const ekle = async () => {
    if (!secili.length) return;
    setEkleniyor(true);
    try {
      const n = await haftamEkEkle(
        satir.id,
        ders.no,
        secili.map((x) => ({ tur: x.tur, baslik: x.baslik, metin: x.metin, cevap: x.cevap, kaynak: 'yapay_zeka' as const }))
      );
      basariBildir(`${n} not derse eklendi`, `Ders ${ders.no} · Kendi notlarım`);
      onEklendi();
      onClose();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Not eklenemedi.');
    } finally {
      setEkleniyor(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      icon={Sparkles}
      title={`Ders ${ders.no} için ek öneri`}
      description="Beğendiğinizi seçin; derse “Kendi notlarım” olarak eklenir"
      id="haftam-ek-oneri"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} disabled={calisiyor || !ai || ai === 'yok'} onClick={() => void oner(tur)}>
            Yeniden öner
          </button>
          <button type="button" className={cx(BTN, 'ui-btn-primary w-28')} disabled={!secili.length || ekleniyor} onClick={() => void ekle()}>
            {ekleniyor ? 'Ekleniyor…' : 'Derse ekle'}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Segmented
          size="sm"
          value={tur}
          onChange={setTur}
          items={[
            { value: 'soru', label: 'Soru' },
            { value: 'etkinlik', label: 'Etkinlik' },
            { value: 'deney', label: 'Deney' },
          ]}
        />
        {ai === 'yok' && <p className="text-xs text-warning-fg">Yapay zekâ anahtarı tanımlı değil (Vercel › GEMINI_API_KEY). Sayfanın geri kalanı yapay zekâsız çalışır.</p>}
        {calisiyor && (
          <div className="space-y-2" aria-live="polite">
            {[0, 1, 2].map((i) => (
              <span key={i} className="iskelet block h-14 rounded-xl" aria-hidden="true" />
            ))}
            <p className="text-2xs text-muted">{bekleme || 'Öneriler hazırlanıyor…'}</p>
          </div>
        )}
        {hata && <p className="text-xs text-danger-fg">{hata}</p>}
        {/* Aşama 494: deney önerisinde güvenlik satırı yoksa öğretmen uyarılır */}
        {liste && tur === 'deney' && liste.some((o) => !/g[üu]venlik/i.test(`${o.baslik} ${o.metin}`)) && (
          <p className="text-xs text-warning-fg">Bazı deney önerilerinde “Güvenlik” satırı yok. Sınıfta yapmadan önce önlemleri kendiniz denetleyin.</p>
        )}
        {liste && (
          <ul className="space-y-2">
            {liste.map((o, n) => (
              <li key={n}>
                <label className={cx('flex gap-2.5 rounded-xl border px-3 py-2 cursor-pointer transition-colors', o.secili ? 'border-brand/40 bg-brand-soft/50' : 'border-line hover:bg-surface-2')}>
                  <input
                    type="checkbox"
                    className="mt-1 accent-[var(--color-brand)]"
                    checked={o.secili}
                    onChange={() => setListe((l) => (l || []).map((x, i) => (i === n ? { ...x, secili: !x.secili } : x)))}
                  />
                  <span className="min-w-0">
                    {o.baslik && <span className="block text-xs font-semibold text-fg">{o.baslik}</span>}
                    <span className="block text-sm text-fg-2 leading-snug">{o.metin}</span>
                    {o.cevap && <span className="block text-xs text-success-fg mt-0.5">Beklenen: {o.cevap}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="rounded-xl bg-surface-2 px-3 py-2 text-2xs text-muted">
          <span className="font-semibold text-fg-2">Yapay zekâ önerisidir; derste kullanmadan önce kontrol edin.</span> Yapay zekâya yalnız planın bu dersi gider. Öğrenci, şube ve deneme bilgisi gitmez. Öneriyi kontrol edip siz seçersiniz.
          <button type="button" className="ui-link text-2xs ml-1" onClick={() => setGor((x) => !x)}>
            {gor ? 'Gizle' : 'Ne gidiyor?'}
          </button>
          {gor && <pre className="mt-1.5 whitespace-pre-wrap font-sans text-fg-2">{gidenMetin}</pre>}
        </div>
      </div>
    </Modal>
  );
};

export default YzOneri;
