// ============================================================================
// Aşama 430: Haftam › DERSTE (tam ekran, tek adım). Büyük yazı, bölüm süresi; süre aşılınca planın "Zaman" önerisi.
// "Tahtaya göster": öğretmen notları gizlenir, yalnız tahtaya yazılacak / sorulacak olan kara tahta üstünde dev puntoda
// (akıllı tahtaya yansıtılır). Klavye: ← → ya da boşluk ilerler, T tahtaya geçer. Hiçbir şey kaydedilmez.
// Aşama 432: "Göz kulak" listesi (denemede kritik / takviye, geçen derslerde zorlanan); zorlanana dokunulur, ders sonu
// notunda o öğrenciler seçili gelir.
// Aşama 480: tahta ekranı öğrencinin okuyacağı her şeyi taşır: üstte "Bugünkü hedefimiz", ortada soru / tahta yazısı (yoksa adımın
// yönergesi), altta kitap sayfası, grup çalışması ve bölümün kalan süresi; yazı boyutu 3 kademe (cihazda hatırlanır, uzun metinde
// kendiliğinden küçülür). Notlar görünümünde de dersin hedefi en üsttedir. Öğrenci adı ve uyarı tahtada çıkmaz.
// Aşama 481: ders durumu (adım, dokunuşlar, süre) bu cihazda saklanır (sayfa yenilense, telefon kilitlense baştan başlamaz; "Dersi bitir"
// silmeden bırakmaz); ekran uyanık kalır; süre ders saatinden sayılır ve duraklatılır; tahtanın altında sınıf araçları.
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, Clock, Pause, Play, Presentation, Target, UsersRound } from 'lucide-react';
import { Modal, cx } from '../../ui/kit';
import { dataService } from '../../../services/dataService';
import { useEkranUyanik } from '../../../lib/ekranUyanik';
import { devamEt, duraklat, gecenMs, kayitOku, kayitSil, kayitYaz, sureBaslangic, type SureDurumu } from '../../../lib/dersPlani/dersDurumu';
import { SinifAraclari } from './SinifAraclari';
import type { Ders } from '../../../lib/dersPlani/okuyucu';
import { adimDizisi, adimMetni, dersSuresi, digerOneriler, tahtaPuntosu } from '../../../lib/dersPlani/rehber';
import { BTN, EVRE_TON, Kutu, Not } from './parcalar';

const PUNTO = ['text-2xl sm:text-4xl', 'text-3xl sm:text-5xl', 'text-4xl sm:text-6xl'];
const PUNTO_AD = ['Küçük', 'Orta', 'Büyük'];
const PUNTO_ANAHTAR = 'haftam.tahtaPunto';
const puntoOku = () => {
  try {
    const n = Number(window.localStorage.getItem(PUNTO_ANAHTAR));
    return n === 0 || n === 2 ? n : 1;
  } catch {
    return 1;
  }
};

const mmss = (s: number) => `${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(s) % 60).padStart(2, '0')}`;

/** onBitti (Aşama 431): "Dersi bitir" ders sonu notunu açar (432: derste dokunulan öğrencilerle); verilmezse pencere kapanır */
export const Derste: React.FC<{
  ders: Ders;
  sube: string;
  gozKulak?: Array<{ id: string; ad: string; neden: string }>;
  onClose: () => void;
  onBitti?: (dokunulan: string[]) => void;
  /** Aşama 481: durumun cihazda saklanacağı anahtar (plan + şube + ders no) */
  kayitAnahtar?: string;
  /** şubenin sınıf kimliği (sınıf araçları için öğrenci listesi) */
  subeId?: string;
  /** dersin bugünkü başlangıç saati ("08:30"); verilirse süre ders saatinden sayılır */
  dersBas?: string | null;
}> = ({ ders, sube, gozKulak = [], onClose, onBitti, kayitAnahtar, subeId, dersBas }) => {
  useEkranUyanik(true);
  const dizi = useMemo(() => adimDizisi(ders), [ders]);
  const kayitli = useRef(kayitOku(kayitAnahtar)).current;
  const [dokunus, setDokunus] = useState<Record<string, number>>(kayitli?.dokunus || {});
  const [k, setKRaw] = useState(() => Math.min(kayitli?.k ?? 0, Math.max(0, dizi.length - 1)));
  const setK = (f: number | ((x: number) => number)) => setKRaw(f);
  const [sureDurum, setSureDurum] = useState<SureDurumu>(() =>
    // kayıtlı süre yalnız ders süresinin biraz üstüne kadar geçerli; çok eskiyse (cihaz günlerce kapalıydı) yeniden başlar
    kayitli && gecenMs(kayitli.sure, Date.now()) <= (dersSuresi(ders) + 30) * 60000 ? kayitli.sure : sureBaslangic(new Date(), dersBas, dersSuresi(ders), !!dersBas)
  );
  const durdu = sureDurum.devam == null;
  useEffect(() => {
    kayitYaz(kayitAnahtar, { k, dokunus, sure: sureDurum });
  }, [kayitAnahtar, k, dokunus, sureDurum]);
  const ogrenciler = useMemo(
    () =>
      subeId
        ? dataService
            .getStudents()
            .filter((o) => o.classId === subeId)
            .sort((x, y) => x.name.localeCompare(y.name, 'tr'))
            .map((o) => ({ id: o.id, ad: o.name }))
        : [],
    [subeId]
  );
  const [tahta, setTahta] = useState(false);
  const [punto, setPunto] = useState(puntoOku);
  const puntoDegis = () =>
    setPunto((x) => {
      const y = (x + 1) % 3;
      try {
        window.localStorage.setItem(PUNTO_ANAHTAR, String(y));
      } catch {
        /* kayıt yoksa yalnız bu açılışta geçerli */
      }
      return y;
    });
  const [, tik] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tik((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      const hedef = ev.target as HTMLElement | null;
      if (hedef && /^(INPUT|TEXTAREA|SELECT)$/.test(hedef.tagName)) return;
      if (ev.key === 'ArrowRight' || ev.key === ' ') {
        ev.preventDefault();
        setK((x) => Math.min(x + 1, dizi.length - 1));
      }
      if (ev.key === 'ArrowLeft') setK((x) => Math.max(x - 1, 0));
      if (ev.key.toLowerCase() === 't') setTahta((x) => !x);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [dizi.length]);

  if (!dizi.length) {
    return (
      <Modal open onClose={onClose} size="sm" icon={Presentation} title={`Ders ${ders.no}`} id="haftam-derste">
        <p className="text-sm text-muted">Bu derste adım adım akış bulunamadı. Planın ders akışını sayfadan okuyabilirsiniz.</p>
      </Modal>
    );
  }
  const cur = dizi[k];
  const a = cur.adim;
  const gecen = Math.floor(gecenMs(sureDurum, Date.now()) / 1000);
  const sure = dersSuresi(ders) * 60;
  const kalan = (cur.evre.bit ?? dersSuresi(ders)) * 60 - gecen;
  const zaman = digerOneriler(ders).find((o) => /zaman/i.test(o.tur));
  const tahtaMetni = [...a.tahta, ...a.sor.map((s) => `“${s}”`), ...(a.sor.length ? [] : a.alinti.map((s) => `“${s}”`))];
  const son = k === dizi.length - 1;
  // tahtada gösterilecek metin: soru / tahta yazısı; yoksa adımın kendi yönergesi (boş ekran kalmaz)
  const tahtaYazi = tahtaMetni.length ? tahtaMetni : [adimMetni(a)].filter((x) => x && x !== 'Sınıfa sorun:');
  const yaziPuntosu = PUNTO[tahtaPuntosu(tahtaYazi.join(' ').length, punto)];
  const hedef = ders.hedef || '';
  return (
    <Modal
      open
      onClose={onClose}
      size="full"
      icon={Presentation}
      title={`${sube} · Ders ${ders.no}`}
      description={ders.ad}
      id="haftam-derste"
      baslikSag={
        <span className="text-xs tabular-nums text-muted">
          Ders {mmss(gecen)} / {mmss(sure)}
        </span>
      }
      footer={
        <div className="flex flex-wrap items-center gap-2 w-full">
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={() => setK((x) => Math.max(0, x - 1))} disabled={k === 0}>
            <ChevronLeft className="w-3.5 h-3.5" />
            Önceki
          </button>
          <button type="button" className={cx(BTN, 'ui-btn-secondary w-32')} aria-pressed={tahta} onClick={() => setTahta((x) => !x)}>
            <Presentation className="w-3.5 h-3.5" />
            {tahta ? 'Notlara dön' : 'Tahtaya göster'}
          </button>
          {tahta && (
            <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={puntoDegis} title="Tahta yazısının boyutu">
              Yazı: {PUNTO_AD[punto]}
            </button>
          )}
          <span className="ml-auto text-xs text-muted tabular-nums hidden sm:inline">
            {k + 1} / {dizi.length} · ← → ilerle · T tahta
          </span>
          {son ? (
            <button type="button" className={cx(BTN, 'ui-btn-primary w-32 max-sm:ml-auto')} onClick={() => {
                kayitSil(kayitAnahtar);
                if (onBitti) onBitti(Object.keys(dokunus));
                else onClose();
              }}>
              <Check className="w-3.5 h-3.5" />
              Dersi bitir
            </button>
          ) : (
            <button type="button" className={cx(BTN, 'ui-btn-primary w-32 max-sm:ml-auto')} onClick={() => setK((x) => x + 1)}>
              Yaptım, sonraki
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      }
    >
      <div className="flex gap-1 mb-4" aria-hidden="true">
        {dizi.map((d, n) => (
          <span key={n} className={cx('h-1 flex-1 rounded-full transition-opacity duration-300', EVRE_TON[ders.evreler.indexOf(d.evre) % 3], n <= k ? 'opacity-100' : 'opacity-20')} />
        ))}
      </div>
      {tahta ? (
        <>
        <div className="hf-tahta min-h-[60vh] rounded-2xl flex flex-col px-4 sm:px-8 py-5 text-center">
          <div className="hf-ad text-xs font-bold uppercase tracking-[0.2em]">Bugünkü hedefimiz</div>
          <p className="mt-1 text-base sm:text-xl font-medium leading-snug line-clamp-3 mx-auto max-w-4xl">{hedef || ders.ad}</p>
          <div className="flex-1 grid place-items-center py-6">
            <div className="space-y-6 max-w-5xl">
              <div className="hf-ad text-xs font-bold uppercase tracking-[0.2em]">{cur.evre.baslik || cur.evre.ad}</div>
              {tahtaYazi.length ? (
                tahtaYazi.map((t) => (
                  <p key={t} className={cx(yaziPuntosu, 'font-semibold tracking-tight leading-tight', t.startsWith('“') && 'hf-tahta-soru')}>
                    {t}
                  </p>
                ))
              ) : (
                <p className={cx(yaziPuntosu, 'font-semibold')}>{ders.ad}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-base sm:text-xl font-semibold">
            {a.sayfa.length > 0 && (
              <span className="inline-flex items-center gap-2 hf-tahta-soru">
                <BookOpen className="w-5 h-5" />
                Ders kitabı s. {a.sayfa.join(', ')}
              </span>
            )}
            {a.gruplama && (
              <span className="inline-flex items-center gap-2">
                <UsersRound className="w-5 h-5" />
                Grup çalışması
              </span>
            )}
            {kalan >= 0 && (
              <span className="inline-flex items-center gap-2 tabular-nums">
                <Clock className="w-5 h-5" />
                {mmss(kalan)}
              </span>
            )}
          </div>
        </div>
        <SinifAraclari ogrenciler={ogrenciler} />
        </>
      ) : (
        <div className={cx('grid gap-5', gozKulak.length > 0 && 'lg:grid-cols-[1fr_18rem]')}>
        <div className="space-y-4 max-w-4xl min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="ui-chip ui-chip-brand">
              {cur.evre.ad} · {cur.i + 1}/{cur.n}
            </span>
            {cur.evre.baslik && <span className="text-sm font-semibold text-fg">{cur.evre.baslik}</span>}
            <span className={cx('ml-auto inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums', durdu ? 'text-muted' : kalan < 0 ? 'text-danger-fg' : kalan < 120 ? 'text-warning-fg' : 'text-muted')}>
              <Clock className="w-3.5 h-3.5" />
              {durdu ? 'Süre duraklatıldı' : kalan < 0 ? `bu bölüm ${mmss(kalan)} aştı` : `bu bölüme ${mmss(kalan)} kaldı`}
              <button
                type="button"
                className="ui-btn-mini"
                aria-label={durdu ? 'Süreyi devam ettir' : 'Süreyi duraklat'}
                title={durdu ? 'Devam' : 'Duraklat (zil, kesinti)'}
                onClick={() => setSureDurum((x) => (x.devam == null ? devamEt(x, Date.now()) : duraklat(x, Date.now())))}
              >
                {durdu ? <Play /> : <Pause />}
              </button>
            </span>
          </div>
          {hedef && (
            <p className="text-xs text-muted leading-relaxed line-clamp-2" title={hedef}>
              <span className="font-semibold text-fg-2">Hedef: </span>
              {hedef}
            </p>
          )}
          <p className="text-xl sm:text-2xl font-medium text-fg leading-snug">{adimMetni(a)}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {a.sor.map((s) => (
              <Kutu key={s} tur="sor" buyuk>
                “{s}”
              </Kutu>
            ))}
            {a.tahta.length > 0 && (
              <Kutu tur="tahta" buyuk>
                {a.tahta.join(' · ')}
              </Kutu>
            )}
            {a.sor.length === 0 &&
              a.alinti.map((s) => (
                <Kutu key={s} tur="soyle" buyuk>
                  “{s}”
                </Kutu>
              ))}
            {a.sayfa.length > 0 && <Kutu tur="sayfa">Ders kitabı s. {a.sayfa.join(', ')}</Kutu>}
            {a.cevap && (
              <p className="sm:col-span-2 text-base text-success-fg leading-snug">
                <span className="font-semibold">Beklenen cevap: </span>
                {a.cevap}
              </p>
            )}
          </div>
          {kalan < 0 && zaman && (
            <Not ton="warning" Icon={Clock} ad="Süre aşıldı · plandaki öneri">
              {zaman.metin}
            </Not>
          )}
          {cur.i === cur.n - 1 && cur.evre.ogrenci && (
            <Not ton="info" Icon={Target} ad="Geçmeden kontrol edin: öğrenci şunu yapabiliyor mu?">
              {cur.evre.ogrenci}
            </Not>
          )}
        </div>
        {gozKulak.length > 0 && (
          <aside className="space-y-2">
            <div className="ui-eyebrow">Göz kulak · {sube}</div>
            <ul className="space-y-1.5">
              {gozKulak.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    className="ui-secim w-full justify-between h-auto py-1.5 text-left"
                    aria-pressed={!!dokunus[g.id]}
                    onClick={() => setDokunus((d) => ({ ...d, [g.id]: (d[g.id] || 0) + 1 }))}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-fg truncate">{g.ad}</span>
                      <span className="block text-2xs text-muted truncate">{g.neden}</span>
                    </span>
                    {dokunus[g.id] ? <span className="ui-chip ui-chip-warning">zorlandı ×{dokunus[g.id]}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-2xs text-muted">Zorlanana dokunun; ders sonu notunda seçili gelir.</p>
          </aside>
        )}
        </div>
      )}
    </Modal>
  );
};

export default Derste;
