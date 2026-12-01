import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { loadPdfJs } from '../../../lib/deneme/kitapcik';
import { sayfadanKapak, type Kapak } from '../../../lib/belgeKapak';
import type { TeacherDocument } from '../../../types';
import './kitapOkuyucu.css';

// ============================================================================
// Aşama 450: KİTAP OKUYUCU — PDF gerçek bir kitap gibi sayfa çevrilerek okunur.
//  • Bilgisayarda çift sayfa (kapak tek başına sağda), dar ekranda (telefon) tek sayfa.
//  • Yalnız açık sayfalar ve bir sonraki/önceki çift çizilir; uzaktaki sayfaların resmi bellekten bırakılır.
//    PDF parça parça istenir (pdf.js aralıklı okuma): uzun belgenin hepsi inmeden ilk sayfa görünür.
//  • Çevirme: yaprak 14 ince dikey şeritten oluşur; her şerit bir öncekine bağlı ve biraz daha döner →
//    kâğıt köşeden kalkar, ortadan bükülür, karşı sayfaya yatar; alttaki sayfaya gölge düşer.
//    Yalnız transform (rotateY) + opacity. Şeritler aynı sayfa resmini paylaşır (ek indirme yok).
//  • Oklar, ← → tuşları, sayfayı tutup sürükleme (yarıyı geçmezse geri yatar), Esc kapatır.
//  • Eski PDF'te kapak yoksa (yükleyen / yönetici açtığında) ilk sayfadan kapak üretilir (onKapak).
// ============================================================================

const SERIT = 14;
const KIVRIM = 75; // en çok kıvrılma (derece)
const SAKLA = 10; // bellekte tutulan sayfa resmi
const yumusak = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const azalt = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface Ctx {
  yon: 1 | -1;
  kok: HTMLDivElement;
  seritler: Array<{ s: HTMLDivElement; onI: HTMLElement; arI: HTMLElement; onP: HTMLElement }>;
  ortular: HTMLElement[];
  t: number;
}

export const KitapOkuyucu: React.FC<{
  belge: TeacherDocument;
  url: string;
  klasorAdi: string;
  onKapat: () => void;
  onIndir: () => void;
  kapakIste?: boolean;
  onKapak?: (k: Kapak) => void;
}> = ({ belge, url, klasorAdi, onKapat, onIndir, kapakIste, onKapak }) => {
  const [hata, setHata] = useState<string | null>(null);
  const [sayfaSayisi, setSayfaSayisi] = useState(0);
  const [oran, setOran] = useState(1.414); // yükseklik / en
  const [konum, setKonum] = useState(0); // çift: soldaki sayfa (0 = kapak sağda tek); tek: sayfa no (1..)
  const [cift, setCift] = useState(true);
  const [olcu, setOlcu] = useState<{ pw: number; ph: number } | null>(null);
  const [resimler, setResimler] = useState<Map<number, string>>(() => new Map());
  const [alt, setAlt] = useState<{ sol: number; sag: number } | null>(null); // çevirme sırasında alttaki sayfalar
  const [donuyor, setDonuyor] = useState(false);

  const docRef = useRef<any>(null);
  const masaRef = useRef<HTMLDivElement>(null);
  const kitapRef = useRef<HTMLDivElement>(null);
  const yaprakRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<Ctx | null>(null);
  const resimRef = useRef(resimler);
  resimRef.current = resimler;
  const bekleyen = useRef(new Map<number, Promise<string | null>>());
  const pwRef = useRef(0);

  // PDF'i aç (parça parça)
  useEffect(() => {
    let canli = true;
    let doc: any = null;
    (async () => {
      try {
        const lib = await loadPdfJs();
        doc = await lib.getDocument({ url, disableAutoFetch: true, disableStream: true, rangeChunkSize: 65536, isEvalSupported: false }).promise;
        if (!canli) return void doc.destroy();
        docRef.current = doc;
        const p1 = await doc.getPage(1);
        const v = p1.getViewport({ scale: 1 });
        setOran(v.height / v.width);
        setSayfaSayisi(doc.numPages);
        if (kapakIste && onKapak) {
          void sayfadanKapak(p1, doc.numPages).then((k) => k && onKapak(k)).catch(() => undefined);
        }
      } catch (e: any) {
        if (canli) setHata(/password/i.test(String(e?.name || e?.message)) ? 'Bu PDF şifreli; okuyucuda açılamıyor. İndirip açabilirsiniz.' : 'Belge açılamadı. İndirip açmayı deneyin.');
      }
    })();
    return () => {
      canli = false;
      docRef.current = null;
      if (doc) void doc.destroy();
      resimRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  // Ölçü: masaya sığan sayfa boyu; dar ekranda tek sayfa
  useLayoutEffect(() => {
    const el = masaRef.current;
    if (!el) return;
    const hesap = () => {
      const r = el.getBoundingClientRect();
      const ikili = r.width >= 700;
      const maxW = r.width - (ikili ? 128 : 16);
      const maxH = r.height - 24;
      const pw = Math.max(120, Math.floor(Math.min(ikili ? maxW / 2 : maxW, maxH / oran)));
      pwRef.current = pw;
      setOlcu({ pw, ph: Math.round(pw * oran) });
      setCift(ikili);
    };
    hesap();
    const ro = new ResizeObserver(hesap);
    ro.observe(el);
    return () => ro.disconnect();
  }, [oran]);

  // tek ↔ çift geçişinde konum aynı sayfada kalır (çiftte soldaki sayfa çift numara)
  useEffect(() => {
    setKonum((k) => (cift ? (k <= 1 ? 0 : k - (k % 2)) : Math.max(1, k || 1)));
  }, [cift]);

  // Sayfa resmi (önbellekli). Çözünürlük ekrana göre (en çok 2 kat).
  const sayfaResmi = useCallback((n: number): Promise<string | null> => {
    const doc = docRef.current;
    if (!doc || n < 1 || n > doc.numPages) return Promise.resolve(null);
    const hazir = resimRef.current.get(n);
    if (hazir) return Promise.resolve(hazir);
    const b = bekleyen.current.get(n);
    if (b) return b;
    const is = (async () => {
      try {
        const page = await doc.getPage(n);
        const v1 = page.getViewport({ scale: 1 });
        const hedef = Math.max(pwRef.current, 200) * Math.min(window.devicePixelRatio || 1, 2);
        const vp = page.getViewport({ scale: hedef / v1.width });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        const ctx = c.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
        c.width = c.height = 0;
        if (!blob || !docRef.current) return null;
        const u = URL.createObjectURL(blob);
        setResimler((m) => new Map(m).set(n, u));
        return u;
      } catch {
        return null;
      } finally {
        bekleyen.current.delete(n);
      }
    })();
    bekleyen.current.set(n, is);
    return is;
  }, []);

  // Görünen + bir sonraki/önceki çift hazırlanır; uzaktakiler bırakılır
  useEffect(() => {
    if (!sayfaSayisi) return;
    const yakin = cift ? [konum, konum + 1, konum + 2, konum + 3, konum - 1, konum - 2] : [konum, konum + 1, konum - 1];
    yakin.forEach((n) => void sayfaResmi(n));
    const m = resimRef.current;
    if (m.size > SAKLA) {
      const uzak = [...m.keys()].filter((n) => Math.abs(n - konum) > 4);
      if (uzak.length) {
        setResimler((eski) => {
          const yeni = new Map(eski);
          uzak.forEach((n) => {
            URL.revokeObjectURL(yeni.get(n)!);
            yeni.delete(n);
          });
          return yeni;
        });
      }
    }
  }, [konum, cift, sayfaSayisi, sayfaResmi, olcu?.pw]);

  const ilkSon = cift ? [Math.max(konum, 1), Math.min(konum + 1, sayfaSayisi)] : [konum, konum];
  const geriVar = cift ? konum > 0 : konum > 1;
  const ileriVar = cift ? konum + 1 < sayfaSayisi : konum < sayfaSayisi;

  // ---- kıvrılan yaprak (DOM elle kurulur; React bu kutunun içine çizmez) ----
  const yuzYap = (resim: string | null, x: number, pw: number, ph: number, arka: boolean) => {
    const f = document.createElement('div');
    f.className = 'ko-yuz' + (arka ? ' arka' : '');
    const ic = document.createElement('div');
    ic.className = 'ko-ic';
    ic.style.cssText = `width:${pw}px;height:${ph}px;transform:translateX(${x}px);${resim ? `background-image:url("${resim}")` : ''}`;
    const isik = document.createElement('div');
    isik.className = 'ko-isik';
    const parla = document.createElement('div');
    parla.className = 'ko-parla';
    f.append(ic, isik, parla);
    return { f, isik, parla };
  };

  const ciz = (t: number) => {
    const a = ctxRef.current;
    if (!a) return;
    a.t = t;
    const temel = -180 * t;
    const k = Math.sin(Math.PI * t) * KIVRIM;
    let once = 0;
    a.seritler.forEach((o, i) => {
      const u = i / (SERIT - 1);
      const top = Math.max(-180, Math.min(0, temel - k * Math.pow(u, 1.7))); // dış kenar önden gider
      o.s.style.transform = `rotateY(${top - once}deg)`;
      once = top;
      const yan = Math.abs(Math.sin((top * Math.PI) / 180));
      o.onI.style.opacity = (yan * 0.38).toFixed(3);
      o.arI.style.opacity = (yan * 0.3).toFixed(3);
      o.onP.style.opacity = (Math.max(0, Math.cos(((top + 40) * Math.PI) / 180)) * Math.sin(Math.PI * t) * 0.18).toFixed(3);
    });
    const g = Math.sin(Math.PI * t);
    a.ortular.forEach((o) => (o.style.opacity = (g * 0.9).toFixed(3)));
  };

  const hazirla = async (yon: 1 | -1): Promise<Ctx | null> => {
    if (ctxRef.current || donuyor || !olcu || !yaprakRef.current || !kitapRef.current) return null;
    if ((yon > 0 && !ileriVar) || (yon < 0 && !geriVar)) return null;
    const { pw, ph } = olcu;
    let onN: number, arkaN: number, altSol: number, altSag: number;
    if (cift) {
      if (yon > 0) [onN, arkaN, altSol, altSag] = [konum + 1, konum + 2, konum, konum + 3];
      else [onN, arkaN, altSol, altSag] = [konum - 1, konum, konum - 2, konum + 1];
    } else if (yon > 0) [onN, arkaN, altSol, altSag] = [konum, 0, konum + 1, 0];
    else [onN, arkaN, altSol, altSag] = [konum - 1, 0, konum, 0];
    setDonuyor(true);
    const [onR, arR] = await Promise.all([sayfaResmi(onN), arkaN ? sayfaResmi(arkaN) : Promise.resolve(null)]);
    setAlt({ sol: altSol, sag: altSag });
    const sw = pw / SERIT;
    const kok = document.createElement('div');
    kok.className = 'ko-kivrim';
    kok.style.left = cift ? `${pw}px` : '0';
    let ebeveyn: HTMLElement = kok;
    const seritler: Ctx['seritler'] = [];
    for (let i = 0; i < SERIT; i++) {
      const s = document.createElement('div');
      s.className = 'ko-serit';
      s.style.width = `${sw + 1}px`; // 1 px bindirme: şerit araları görünmez
      s.style.left = i ? `${sw}px` : '0';
      const on = yuzYap(onR, -i * sw, pw, ph, false);
      const ar = yuzYap(arR, -(SERIT - 1 - i) * sw, pw, ph, true);
      s.append(on.f, ar.f);
      ebeveyn.append(s);
      ebeveyn = s;
      seritler.push({ s, onI: on.isik, arI: ar.isik, onP: on.parla });
    }
    yaprakRef.current.append(kok);
    const ortular = [...kitapRef.current.querySelectorAll<HTMLElement>('.ko-ortu')];
    ctxRef.current = { yon, kok, seritler, ortular, t: yon > 0 ? 0 : 1 };
    ciz(ctxRef.current.t);
    return ctxRef.current;
  };

  const bitir = (basarili: boolean) => {
    const a = ctxRef.current;
    if (!a) return;
    if (basarili) setKonum((k) => k + a.yon * (cift ? 2 : 1));
    // yeni sayfalar çizildikten sonra yaprak kalkar (göz kırpması olmasın)
    requestAnimationFrame(() => {
      a.kok.remove();
      a.ortular.forEach((o) => (o.style.opacity = '0'));
      ctxRef.current = null;
      setAlt(null);
      setDonuyor(false);
    });
  };

  const oynat = (hedef: number, sonra: () => void) => {
    const a = ctxRef.current;
    if (!a) return;
    const bas = a.t;
    const fark = hedef - bas;
    const sure = azalt() || document.hidden ? 0 : Math.max(260, 950 * Math.abs(fark));
    const t0 = performance.now();
    const adim = (now: number) => {
      const p = sure ? Math.min(1, (now - t0) / sure) : 1;
      ciz(bas + fark * yumusak(p));
      if (p < 1) requestAnimationFrame(adim);
      else sonra();
    };
    if (sure) requestAnimationFrame(adim);
    else adim(t0);
  };

  const cevir = async (yon: 1 | -1) => {
    const a = await hazirla(yon);
    if (!a) return;
    oynat(yon > 0 ? 1 : 0, () => bitir(true));
  };

  // ← → tuşları
  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        void cevir(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void cevir(-1);
      }
    };
    window.addEventListener('keydown', tus);
    return () => window.removeEventListener('keydown', tus);
  });

  // sayfayı tutup sürükleme: sağ yarı ileri, sol yarı geri; yarıyı geçmezse geri yatar
  const sur = useRef<{ x0: number; yon: 1 | -1; gen: number; basladi: boolean; id: number; hazirlaniyor?: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (donuyor || !kitapRef.current) return;
    const r = kitapRef.current.getBoundingClientRect();
    sur.current = { x0: e.clientX, yon: e.clientX > r.left + r.width / 2 ? 1 : -1, gen: cift ? r.width : r.width * 1.2, basladi: false, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = sur.current;
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0;
    if (!s.basladi) {
      if (Math.abs(dx) < 8 || s.hazirlaniyor) return;
      s.hazirlaniyor = true;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(s.id); // parmak sayfanın dışına kaysa da sürükleme sürer
      } catch {
        /* işaretçi yakalanamazsa yine çalışır */
      }
      void hazirla(s.yon).then((a) => {
        if (!a || sur.current !== s) {
          if (a) bitir(false);
          sur.current = null;
          return;
        }
        s.basladi = true;
      });
      return;
    }
    const p = Math.max(0, Math.min(1, (s.yon > 0 ? -dx : dx) / s.gen));
    ciz(s.yon > 0 ? p : 1 - p);
  };
  const birak = (e: React.PointerEvent) => {
    const s = sur.current;
    sur.current = null;
    if (!s) return;
    if (!s.basladi) {
      if (!s.hazirlaniyor && e.type === 'pointerup' && Math.abs(e.clientX - s.x0) < 8) void cevir(s.yon); // dokunma
      return;
    }
    const a = ctxRef.current;
    if (!a) return;
    const ilerledi = s.yon > 0 ? a.t > 0.3 : a.t < 0.7;
    oynat(ilerledi ? (s.yon > 0 ? 1 : 0) : s.yon > 0 ? 0 : 1, () => bitir(ilerledi));
  };

  const solN = alt ? alt.sol : konum;
  const sagN = alt ? alt.sag : konum + 1;
  const sayfa = (n: number, cls: string) => {
    const bos = n < 1 || n > sayfaSayisi;
    const r = bos ? undefined : resimler.get(n);
    return (
      <div className={`ko-sayfa ${cls}${bos ? ' bos' : ''}`}>
        {!bos && (r ? <img src={r} alt={`Sayfa ${n}`} draggable={false} /> : <span className="ko-bekle" aria-hidden="true" />)}
        <div className="ko-ortu" />
      </div>
    );
  };

  return (
    <Modal
      open
      onClose={onKapat}
      title={belge.title}
      description={`${klasorAdi} · ${belge.subject}${sayfaSayisi ? ` · ${sayfaSayisi} sayfa` : ''}`}
      size="full"
      yukseklik="tam"
      govdeClass="p-0 flex-1 min-h-0 flex flex-col"
      id="kitap-okuyucu"
      baslikSag={
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm w-24" onClick={onIndir}>
          <Download className="w-3.5 h-3.5" />
          İndir
        </button>
      }
    >
      <div className="ko-masa" ref={masaRef}>
        {hata ? (
          <p className="text-sm text-muted text-center px-6">{hata}</p>
        ) : !sayfaSayisi || !olcu ? (
          <span className="ko-bekle" role="status" aria-label="Belge yükleniyor" />
        ) : (
          <>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon ko-ok g" onClick={() => void cevir(-1)} disabled={!geriVar || donuyor} aria-label="Önceki sayfa">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div
              className={`ko-kitap${cift ? '' : ' tek'}`}
              ref={kitapRef}
              style={{ width: cift ? olcu.pw * 2 : olcu.pw, height: olcu.ph }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={birak}
              onPointerCancel={birak}
            >
              <div className="ko-golge" aria-hidden="true" />
              {cift ? (
                <>
                  {sayfa(solN, 'sol')}
                  {sayfa(sagN, 'sag')}
                </>
              ) : (
                sayfa(alt ? alt.sol : konum, 'sol')
              )}
              <div className="ko-yaprak" ref={yaprakRef} aria-hidden="true" />
              <span className="ko-kose" aria-hidden="true" />
            </div>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon ko-ok i" onClick={() => void cevir(1)} disabled={!ileriVar || donuyor} aria-label="Sonraki sayfa">
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
      {sayfaSayisi > 0 && (
        <div className="ko-alt">
          <span aria-live="polite" className="tabular-nums">
            {ilkSon[0] === ilkSon[1] ? `Sayfa ${ilkSon[0]} / ${sayfaSayisi}` : `Sayfa ${ilkSon[0]}–${ilkSon[1]} / ${sayfaSayisi}`}
          </span>
          <span className="ko-serit-cubuk" aria-hidden="true">
            <i style={{ transform: `scaleX(${ilkSon[1] / sayfaSayisi})` }} />
          </span>
        </div>
      )}
    </Modal>
  );
};

export default KitapOkuyucu;
