import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Volume2, VolumeX } from 'lucide-react';
import { Modal } from '../../ui/kit';
import { loadPdfJs } from '../../../lib/deneme/kitapcik';
import { sayfadanKapak, type Kapak } from '../../../lib/belgeKapak';
import { kivrimHesapla, yolNoktasi, birakmaKarari, cssMatris, cssCokgen, type Nokta, type Cizgi } from '../../../lib/sayfaKivrim';
import { sayfaSesiCal, sesAcikMi, sesAyarla } from '../../../lib/sayfaSesi';
import type { TeacherDocument } from '../../../types';
import './kitapOkuyucu.css';

// ============================================================================
// Aşama 450: KİTAP OKUYUCU — PDF gerçek bir kitap gibi sayfa çevrilerek okunur.
//  • Bilgisayarda çift sayfa (kapak tek başına sağda), dar ekranda (telefon) tek sayfa.
//  • Yalnız açık sayfalar ve bir sonraki/önceki çift çizilir; uzaktaki sayfaların resmi bellekten bırakılır.
//    PDF parça parça istenir (pdf.js aralıklı okuma): uzun belgenin hepsi inmeden ilk sayfa görünür.
//  • Eski PDF'te kapak yoksa (yükleyen / yönetici açtığında) ilk sayfadan kapak üretilir (onKapak).
// Aşama 472 (Mustafa: "çok amatör, düz çevriliyor; köşeden tutunca köşeden çevrilmeli; ses gelmeli; normal görünüm"):
//  • KÖŞEDEN ÇEVİRME: sayfa tutulan köşeden kalkar, köşe parmağı izler; katlanma çizgisi tutulan noktaya göre açılıdır
//    (lib/sayfaKivrim.ts). Arka yüz bir sonraki sayfayı gösterir, kıvrımda ve alttaki sayfada gölge. Bırakınca yarıyı
//    geçtiyse tamamlanır, geçmediyse geri yatar. Ok ve ← → tuşlarında da aynı köşe kıvrılması oynar.
//    Yalnız transform + clip-path + opacity; kendi çözümümüz (hazır kitaplık yok, ek indirme yok).
//  • SES: sayfa yatınca bir kez kâğıt sesi (lib/sayfaSesi.ts, dosyasız); aç/kapa düğmesi, tercih hatırlanır.
//  • GÖRÜNÜM: "Kitap | Normal". Normal = sayfalar alt alta kayar; yalnız ekrana yakın sayfalar çizilir. Seçim hatırlanır.
//  • Hareket azaltma açıksa çevirme kısa sürer.
// ============================================================================

const SAKLA = 10; // bellekte tutulan sayfa resmi
const GORUNUM_ANAHTAR = 'edu_kitap_gorunum';
const azalt = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const yumusak = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const gorunumOku = (): 'kitap' | 'normal' => {
  try {
    return window.localStorage.getItem(GORUNUM_ANAHTAR) === 'normal' ? 'normal' : 'kitap';
  } catch {
    return 'kitap';
  }
};

/** Çevirme türü: A çift sayfa ileri (sağ sayfa) · B çift sayfa geri (sol sayfa) · C tek sayfa ileri · D tek sayfa geri */
type Tur = 'A' | 'B' | 'C' | 'D';
interface Golge {
  el: HTMLDivElement;
  yari: number; // şerit yarı kalınlığı
  tepe: number; // en koyu opaklık
}
interface Ctx {
  tur: Tur;
  ust: boolean;
  W: number;
  H: number;
  bas: Nokta; // bırakılınca geri yattığı yer
  tamam: Nokta; // tamamlanınca vardığı yer
  P: Nokta;
  katman: HTMLDivElement;
  on: HTMLDivElement;
  arka: HTMLDivElement;
  golgeAlt: Golge;
  golgeOn: Golge;
  golgeArka: Golge;
  fark: number; // tamamlanınca konum değişimi
  ipucu: boolean; // Aşama 472: fare köşedeyken hafif kalkma (çevirme değil)
}

interface Resim {
  url: string;
  en: number;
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
  const [resimler, setResimler] = useState<Map<number, Resim>>(() => new Map());
  const [donuyor, setDonuyor] = useState(false);
  const [gorunum, setGorunum] = useState<'kitap' | 'normal'>(gorunumOku);
  const [ses, setSes] = useState(sesAcikMi);

  const docRef = useRef<any>(null);
  const masaRef = useRef<HTMLDivElement>(null);
  const kitapRef = useRef<HTMLDivElement>(null);
  const katmanRef = useRef<HTMLDivElement>(null);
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
      resimRef.current.forEach((r) => URL.revokeObjectURL(r.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  // Ölçü: masaya sığan sayfa boyu; dar ekranda tek sayfa
  useLayoutEffect(() => {
    const el = masaRef.current;
    if (!el || gorunum !== 'kitap') return;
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
  }, [oran, gorunum]);

  // tek ↔ çift geçişinde konum aynı sayfada kalır (çiftte soldaki sayfa çift numara)
  useEffect(() => {
    setKonum((k) => (cift ? (k <= 1 ? 0 : k - (k % 2)) : Math.max(1, k || 1)));
  }, [cift]);

  // Sayfa resmi (önbellekli). Çözünürlük istenen ene göre (ekran yoğunluğuyla, en çok 2 kat); daha büyüğü gerekirse yeniden çizilir.
  const sayfaResmi = useCallback((n: number, en = pwRef.current): Promise<string | null> => {
    const doc = docRef.current;
    if (!doc || n < 1 || n > doc.numPages) return Promise.resolve(null);
    const hedef = Math.max(en, 200) * Math.min(window.devicePixelRatio || 1, 2);
    const hazir = resimRef.current.get(n);
    if (hazir && hazir.en >= hedef * 0.85) return Promise.resolve(hazir.url);
    const b = bekleyen.current.get(n);
    if (b) return b;
    const is = (async () => {
      try {
        const page = await doc.getPage(n);
        const v1 = page.getViewport({ scale: 1 });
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
        setResimler((m) => {
          const yeni = new Map(m);
          const eski = yeni.get(n);
          if (eski) setTimeout(() => URL.revokeObjectURL(eski.url), 1000); // ekrandaki resim yenisi gelene kadar kalsın
          return yeni.set(n, { url: u, en: hedef });
        });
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
  const birak = useCallback((odak: number) => {
    const m = resimRef.current;
    if (m.size <= SAKLA) return;
    const uzak = [...m.keys()].filter((n) => Math.abs(n - odak) > 4);
    if (!uzak.length) return;
    setResimler((eski) => {
      const yeni = new Map(eski);
      uzak.forEach((n) => {
        URL.revokeObjectURL(yeni.get(n)!.url);
        yeni.delete(n);
      });
      return yeni;
    });
  }, []);
  useEffect(() => {
    if (!sayfaSayisi || gorunum !== 'kitap') return;
    const yakin = cift ? [konum, konum + 1, konum + 2, konum + 3, konum - 1, konum - 2] : [konum, konum + 1, konum - 1];
    yakin.forEach((n) => void sayfaResmi(n));
    birak(konum);
  }, [konum, cift, sayfaSayisi, sayfaResmi, olcu?.pw, gorunum, birak]);

  const ilkSon = cift ? [Math.max(konum, 1), Math.min(konum + 1, sayfaSayisi)] : [konum, konum];
  const geriVar = cift ? konum > 0 : konum > 1;
  const ileriVar = cift ? konum + 1 < sayfaSayisi : konum < sayfaSayisi;

  // ---- köşeden kıvrılan yaprak (DOM elle kurulur; React bu katmanın içine çizmez) ----
  const kagit = (resim: string | null, sinif: string, kutuX: number, W: number, H: number) => {
    const el = document.createElement('div');
    el.className = `ko-k ${sinif}`;
    el.style.cssText = `left:${kutuX}px;width:${W}px;height:${H}px;${resim ? `background-image:url("${resim}")` : ''}`;
    return el;
  };
  // Aşama 472: ışık / gölge şeridi. Şeridin ortası katlanma çizgisinde; +y yönü köşe (kalkan) tarafı. Her yüz kendi
  // görünen yarısını gösterir: arka yüzde kıvrım gölgesi + parlama, ön yüzde kırışık gölgesi, alttaki sayfada düşen gölge.
  const golge = (ebeveyn: HTMLDivElement, W: number, H: number, yari: number, tepe: number, sinif: string): Golge => {
    const el = document.createElement('div');
    el.className = `ko-golge-serit ${sinif}`;
    el.style.cssText = `width:${2 * (W + H)}px;height:${2 * yari}px`;
    ebeveyn.append(el);
    return { el, yari, tepe };
  };
  const golgeKoy = (g: Golge, c: Cizgi, guc: number, olcek: number, W: number, H: number) => {
    const L = 2 * (W + H);
    g.el.style.transform = `translate(${c.nokta.x}px,${c.nokta.y}px) rotate(${c.aci}deg) scale(1,${olcek.toFixed(3)}) translate(${-L / 2}px,${-g.yari}px)`;
    g.el.style.opacity = (g.tepe * guc).toFixed(3);
  };

  const ciz = (P: Nokta) => {
    const a = ctxRef.current;
    if (!a) return;
    a.P = P;
    const k = kivrimHesapla(P, a.W, a.H, a.ust, a.tur === 'B');
    if (!k) {
      a.on.style.clipPath = 'none';
      a.arka.style.clipPath = 'polygon(0 0,0 0,0 0)';
      [a.golgeAlt, a.golgeOn, a.golgeArka].forEach((g) => (g.el.style.opacity = '0'));
      return;
    }
    a.P = k.P;
    a.on.style.clipPath = cssCokgen(k.onKirp);
    a.arka.style.transform = cssMatris(k.arkaMatris);
    a.arka.style.clipPath = cssCokgen(k.arkaKirp);
    // kıvrım büyüdükçe gölge güçlenir ve genişler; sayfa yatarken (sona doğru) yine incelir
    const p = Math.min(1, Math.max(0.015, k.ilerleme));
    const guc = Math.min(1, Math.sqrt(Math.sin(Math.PI * p)) * 1.15);
    const gen = 0.35 + 0.65 * Math.sin(Math.PI * p);
    golgeKoy(a.golgeAlt, k.katKutu, guc, gen, a.W, a.H);
    golgeKoy(a.golgeOn, k.katOn, guc, 1, a.W, a.H);
    golgeKoy(a.golgeArka, k.katArka, guc, 0.6 + 0.4 * gen, a.W, a.H);
  };

  /** Çevirmeyi kurar: alttaki sayfa, ön yüz, arka yüz. Resimler hazır değilse önce çizilir. */
  const hazirla = async (tur: Tur, ust: boolean, ipucu = false): Promise<Ctx | null> => {
    if (ctxRef.current || donuyor || !olcu || !katmanRef.current) return null;
    const ileri = tur === 'A' || tur === 'C';
    if ((ileri && !ileriVar) || (!ileri && !geriVar)) return null;
    const { pw: W, ph: H } = olcu;
    // [ön, arka, alt, kutuX]
    const plan: Record<Tur, [number, number, number, number]> = {
      A: [konum + 1, konum + 2, konum + 3, W],
      B: [konum, konum - 1, konum - 2, 0],
      C: [konum, 0, konum + 1, 0],
      D: [konum - 1, 0, konum, 0],
    };
    const [onN, arkaN, altN, kutuX] = plan[tur];
    setDonuyor(true);
    const [onR, arkaR, altR] = await Promise.all([sayfaResmi(onN), arkaN ? sayfaResmi(arkaN) : null, sayfaResmi(altN)]);
    if (!katmanRef.current || ctxRef.current) {
      if (!ctxRef.current) setDonuyor(false);
      return null;
    }
    const katman = document.createElement('div');
    katman.className = 'ko-cevirme';
    const altEl = kagit(altR, 'alt' + (altR ? '' : ' bos'), kutuX, W, H);
    const on = kagit(onR, 'on', kutuX, W, H);
    // kalkan sayfa ön sayfaya ve alttaki sayfaya gölge düşürür: gölge kırpılmış yaprağın kabından (drop-shadow) gelir
    const arkaKap = document.createElement('div');
    arkaKap.className = 'ko-arka-kap';
    const arka = kagit(arkaR, 'arka', kutuX, W, H);
    arkaKap.append(arka);
    katman.append(altEl, on, arkaKap);
    katmanRef.current.append(katman);
    const C = { x: W, y: ust ? 0 : H };
    const D0 = { x: -W, y: C.y };
    const ctx: Ctx = {
      tur,
      ust,
      W,
      H,
      bas: tur === 'D' ? D0 : C,
      tamam: tur === 'D' ? C : D0,
      P: tur === 'D' ? D0 : C,
      katman,
      on,
      arka,
      golgeAlt: golge(altEl, W, H, W * 0.16, 0.42, 'alt'),
      golgeOn: golge(on, W, H, 18, 0.3, 'on'),
      golgeArka: golge(arka, W, H, W * 0.34, 1, 'arka'),
      fark: { A: 2, B: -2, C: 1, D: -1 }[tur],
      ipucu,
    };
    ctxRef.current = ctx;
    ciz(ctx.P);
    return ctx;
  };

  const bitir = (basarili: boolean) => {
    const a = ctxRef.current;
    if (!a) return;
    animRef.current++; // süren hareket durur
    if (basarili) {
      setKonum((k) => k + a.fark);
      sayfaSesiCal(); // sayfa yatınca bir kez
    }
    // yeni sayfalar çizildikten sonra katman kalkar (göz kırpması olmasın)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        a.katman.remove();
        if (ctxRef.current === a) ctxRef.current = null;
        setDonuyor(false);
      })
    );
  };

  // Ok / tuş: köşe kavisli bir yol izler (kalkış), yavaş başlayıp yavaş oturur
  const animRef = useRef(0);
  const oynat = (hedef: Nokta, sonra: () => void, sureCarpan = 1) => {
    const a = ctxRef.current;
    if (!a) return;
    const tok = ++animRef.current;
    const bas = a.P;
    const yolBoy = Math.hypot(hedef.x - bas.x, hedef.y - bas.y) / (2 * a.W);
    const sure = document.hidden ? 0 : Math.max(azalt() ? 120 : 260, (azalt() ? 220 : 900) * Math.min(1, yolBoy) * sureCarpan);
    const t0 = performance.now();
    const adim = (now: number) => {
      if (tok !== animRef.current) return;
      const p = sure ? Math.min(1, (now - t0) / sure) : 1;
      ciz(yolNoktasi(bas, hedef, yumusak(p), a.H, a.ust));
      if (p < 1) requestAnimationFrame(adim);
      else sonra();
    };
    if (sure) requestAnimationFrame(adim);
    else adim(t0);
  };

  // Bırakınca: kritik sönümlü yay (taşmaz, sallanmaz). Bırakış hızı başlangıç hızıdır: hızlı fırlatınca hızlı tamamlanır,
  // yavaş bırakınca yumuşak oturur.
  const yayla = (hedef: Nokta, v0: Nokta, sonra: () => void) => {
    const a = ctxRef.current;
    if (!a) return;
    if (azalt() || document.hidden) return oynat(hedef, sonra, 0.4);
    const tok = ++animRef.current;
    const w = 13; // açısal frekans (1/sn): oturma ~0,35 sn
    let x = { ...a.P };
    let v = { x: v0.x * 1000, y: v0.y * 1000 }; // px/ms → px/sn
    let once = performance.now();
    const adim = (now: number) => {
      if (tok !== animRef.current) return;
      // yavaş cihazda da aynı sürede oturur: gerçek geçen süre (en çok 0,1 sn) ≤ 8 ms'lik adımlarla (kararlı)
      const dt = Math.min(0.1, (now - once) / 1000);
      once = now;
      const adet = Math.max(1, Math.ceil(dt / 0.008));
      for (let i = 0; i < adet; i++) {
        const h = dt / adet;
        const ax = -w * w * (x.x - hedef.x) - 2 * w * v.x;
        const ay = -w * w * (x.y - hedef.y) - 2 * w * v.y;
        v = { x: v.x + ax * h, y: v.y + ay * h };
        x = { x: x.x + v.x * h, y: x.y + v.y * h };
      }
      const yakin = Math.hypot(x.x - hedef.x, x.y - hedef.y) < 0.6 && Math.hypot(v.x, v.y) < 25;
      ciz(yakin ? hedef : x);
      if (yakin) sonra();
      else requestAnimationFrame(adim);
    };
    requestAnimationFrame(adim);
  };

  const cevir = async (ileri: boolean) => {
    if (gorunum !== 'kitap') return;
    const tur: Tur = cift ? (ileri ? 'A' : 'B') : ileri ? 'C' : 'D';
    // köşe ipucu açıksa aynı yaprak devam eder
    let a = ctxRef.current;
    if (a?.ipucu && a.tur === tur) a.ipucu = false;
    else {
      if (a?.ipucu) return;
      a = await hazirla(tur, false); // tuş / ok: alt köşeden
    }
    if (!a) return;
    oynat(a.tamam, () => bitir(true));
  };

  // ← → tuşları
  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      if (gorunum !== 'kitap') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        void cevir(true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void cevir(false);
      }
    };
    window.addEventListener('keydown', tus);
    return () => window.removeEventListener('keydown', tus);
  });

  // ---- Aşama 472: köşe ipucu — fare dış köşeye gelince sayfa köşesi hafifçe kalkar, ayrılınca geri yatar ----
  const ipucuIs = useRef<string | null>(null); // hazırlanan / açık ipucu ("A-alt" gibi)
  const ipucuBolge = (cx: number, cy: number): { tur: Tur; ust: boolean } | null => {
    if (!kitapRef.current || !olcu) return null;
    const r = kitapRef.current.getBoundingClientRect();
    const esik = Math.min(84, olcu.pw * 0.22);
    const ust = cy - r.top < esik;
    const alt = r.bottom - cy < esik;
    if (!ust && !alt) return null;
    if (r.right - cx < esik && ileriVar) return { tur: cift ? 'A' : 'C', ust };
    if (cift && cx - r.left < esik && geriVar) return { tur: 'B', ust };
    return null;
  };
  const ipucuKapat = () => {
    const a = ctxRef.current;
    ipucuIs.current = null;
    if (!a?.ipucu) return;
    yayla(a.bas, { x: 0, y: 0 }, () => {
      if (ctxRef.current === a && a.ipucu) bitir(false);
    });
  };
  const ipucuAc = (b: { tur: Tur; ust: boolean }) => {
    const anahtar = `${b.tur}-${b.ust ? 'ust' : 'alt'}`;
    if (ipucuIs.current === anahtar) return;
    const a = ctxRef.current;
    if (a && !a.ipucu) return; // gerçek çevirme sürüyor
    if (a?.ipucu) {
      ipucuKapat();
      return; // eski köşe yatınca yeni köşe bir sonraki harekette açılır
    }
    if (donuyor) return;
    ipucuIs.current = anahtar;
    void hazirla(b.tur, b.ust, true).then((c) => {
      if (!c) {
        ipucuIs.current = null;
        return;
      }
      if (ipucuIs.current !== anahtar) return void bitir(false);
      const kalk = c.W * 0.14;
      yayla({ x: c.W - kalk * 1.25, y: c.ust ? kalk * 0.85 : c.H - kalk * 0.85 }, { x: 0, y: 0 }, () => undefined);
    });
  };

  // Sayfayı köşesinden tutup çevirme: köşe parmağı izler; bırakınca hıza göre tamamlanır ya da geri yatar
  const sur = useRef<{ tur: Tur; ust: boolean; x0: number; y0: number; basladi: boolean; hazirlaniyor?: boolean; son?: Nokta; id: number; iz: Array<{ t: number; P: Nokta }> } | null>(null);
  const parmakT = (tur: Tur, cx: number, cy: number): Nokta => {
    const r = kitapRef.current!.getBoundingClientRect();
    const W = olcu!.pw;
    if (tur === 'A') return { x: cx - (r.left + W), y: cy - r.top };
    if (tur === 'B') return { x: r.left + W - cx, y: cy - r.top };
    if (tur === 'C') return { x: cx - r.left, y: cy - r.top };
    // D: soldan geri çekilen sayfa; parmağın yolu sayfanın iki katı hızla ilerler
    const s = sur.current!;
    return { x: -W + (cx - s.x0) * 2, y: (ctxRef.current?.bas.y ?? 0) + (cy - s.y0) };
  };
  const izle = (s: NonNullable<typeof sur.current>, P: Nokta) => {
    const t = performance.now();
    s.iz.push({ t, P });
    while (s.iz.length > 2 && t - s.iz[0].t > 90) s.iz.shift(); // son ~90 ms
    ciz(P);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (!kitapRef.current || !olcu) return;
    const a = ctxRef.current;
    const r = kitapRef.current.getBoundingClientRect();
    const W = olcu.pw;
    // köşe ipucu açıkken tutulursa aynı yaprak sürüklenmeye başlar
    if (a?.ipucu) {
      a.ipucu = false;
      ipucuIs.current = null;
      animRef.current++;
      sur.current = { tur: a.tur, ust: a.ust, x0: e.clientX, y0: e.clientY, basladi: true, id: e.pointerId, iz: [] };
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* yakalanamazsa yine çalışır */
      }
      izle(sur.current, parmakT(a.tur, e.clientX, e.clientY));
      return;
    }
    if (donuyor) return;
    const tur: Tur = cift ? (e.clientX > r.left + W ? 'A' : 'B') : e.clientX > r.left + W / 2 ? 'C' : 'D';
    sur.current = { tur, ust: e.clientY < r.top + r.height / 2, x0: e.clientX, y0: e.clientY, basladi: false, id: e.pointerId, iz: [] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = sur.current;
    if (!s) {
      // fare boşta geziyorsa köşe ipucu
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        const b = ipucuBolge(e.clientX, e.clientY);
        if (b) ipucuAc(b);
        else if (ipucuIs.current) ipucuKapat();
      }
      return;
    }
    if (e.pointerId !== s.id) return;
    s.son = { x: e.clientX, y: e.clientY };
    if (!s.basladi) {
      if (Math.hypot(e.clientX - s.x0, e.clientY - s.y0) < 6 || s.hazirlaniyor) return;
      s.hazirlaniyor = true;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(s.id); // parmak sayfanın dışına kaysa da sürer
      } catch {
        /* yakalanamazsa yine çalışır */
      }
      void hazirla(s.tur, s.ust).then((a) => {
        if (!a || sur.current !== s) {
          if (a) bitir(false);
          sur.current = null;
          return;
        }
        s.basladi = true;
        if (s.son) izle(s, parmakT(s.tur, s.son.x, s.son.y));
      });
      return;
    }
    izle(s, parmakT(s.tur, e.clientX, e.clientY));
  };
  const birakis = (e: React.PointerEvent) => {
    const s = sur.current;
    sur.current = null;
    if (!s) return;
    if (!s.basladi) {
      // dokunma: sağ taraf ileri, sol taraf geri
      if (!s.hazirlaniyor && e.type === 'pointerup' && Math.hypot(e.clientX - s.x0, e.clientY - s.y0) < 6) void cevir(s.tur === 'A' || s.tur === 'C');
      return;
    }
    const a = ctxRef.current;
    if (!a) return;
    // bırakış hızı (px/ms, T uzayında)
    const ilk = s.iz[0];
    const son = s.iz[s.iz.length - 1];
    const dt = ilk && son ? son.t - ilk.t : 0;
    const v = dt > 8 ? { x: (son.P.x - ilk.P.x) / dt, y: (son.P.y - ilk.P.y) / dt } : { x: 0, y: 0 };
    const yon = { x: a.tamam.x - a.bas.x, y: a.tamam.y - a.bas.y };
    const toplam = Math.hypot(yon.x, yon.y);
    const vIleri = (v.x * yon.x + v.y * yon.y) / toplam; // tamamlanma yönündeki hız
    const gidilen = ((a.P.x - a.bas.x) * yon.x + (a.P.y - a.bas.y) * yon.y) / (toplam * toplam);
    const tamamla = birakmaKarari(gidilen, vIleri); // hızlı fırlatma kararı belirler; yavaş bırakışta yarı kuralı
    yayla(tamamla ? a.tamam : a.bas, v, () => bitir(tamamla));
  };
  const onPointerLeave = () => {
    if (!sur.current && ipucuIs.current) ipucuKapat();
  };

  const gorunumSec = (g: 'kitap' | 'normal') => {
    setGorunum(g);
    try {
      window.localStorage.setItem(GORUNUM_ANAHTAR, g);
    } catch {
      /* hatırlanmaz */
    }
  };
  const sesDegis = () => {
    const yeni = !ses; // durum güncelleyicisinin içinde yan etki yok (React onu iki kez çalıştırabilir)
    sesAyarla(yeni);
    setSes(yeni);
  };

  const sayfa = (n: number, cls: string) => {
    const bos = n < 1 || n > sayfaSayisi;
    const r = bos ? undefined : resimler.get(n)?.url;
    return (
      <div className={`ko-sayfa ${cls}${bos ? ' bos' : ''}`}>
        {!bos && (r ? <img src={r} alt={`Sayfa ${n}`} draggable={false} /> : <span className="ko-bekle" aria-hidden="true" />)}
      </div>
    );
  };

  return (
    <Modal
      open
      onClose={onKapat}
      title={belge.title}
      description={`${sayfaSayisi ? `${sayfaSayisi} sayfa · ` : ''}${klasorAdi} · ${belge.subject}`}
      size="full"
      yukseklik="tam"
      govdeClass="p-0 flex-1 min-h-0 flex flex-col"
      id="kitap-okuyucu"
      baslikSag={
        <>
          <div className="ui-seg" role="group" aria-label="Görünüm">
            <button type="button" className="ui-seg-btn" aria-pressed={gorunum === 'kitap'} onClick={() => gorunumSec('kitap')}>
              Kitap
            </button>
            <button type="button" className="ui-seg-btn" aria-pressed={gorunum === 'normal'} onClick={() => gorunumSec('normal')}>
              Normal
            </button>
          </div>
          <button
            type="button"
            className="ui-btn ui-btn-secondary ui-btn-icon"
            onClick={sesDegis}
            aria-pressed={ses}
            aria-label={ses ? 'Sayfa sesini kapat' : 'Sayfa sesini aç'}
            title={ses ? 'Sayfa sesi açık' : 'Sayfa sesi kapalı'}
            id="kitap-ses"
          >
            {ses ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          {/* Aşama 472: telefonda başlığa yer kalsın diye İndir yalnız simge */}
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon sm:hidden" onClick={onIndir} aria-label="İndir">
            <Download className="w-4 h-4" />
          </button>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm w-24 hidden sm:inline-flex" onClick={onIndir}>
            <Download className="w-3.5 h-3.5" />
            İndir
          </button>
        </>
      }
    >
      {hata ? (
        <div className="ko-masa">
          <p className="text-sm text-muted text-center px-6">{hata}</p>
        </div>
      ) : gorunum === 'normal' ? (
        sayfaSayisi > 0 ? (
          <NormalGorunum
            sayfaSayisi={sayfaSayisi}
            oran={oran}
            resimler={resimler}
            sayfaResmi={sayfaResmi}
            baslangic={Math.max(1, konum)}
            onOdak={(n) => {
              birak(n);
              setKonum(cift ? (n <= 1 ? 0 : n - (n % 2)) : n);
            }}
          />
        ) : (
          <div className="ko-masa">
            <span className="ko-bekle" role="status" aria-label="Belge yükleniyor" />
          </div>
        )
      ) : (
        <>
          <div className="ko-masa" ref={masaRef}>
            {!sayfaSayisi || !olcu ? (
              <span className="ko-bekle" role="status" aria-label="Belge yükleniyor" />
            ) : (
              <>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon ko-ok g" onClick={() => void cevir(false)} disabled={!geriVar || donuyor} aria-label="Önceki sayfa">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div
                  className={`ko-kitap${cift ? '' : ' tek'}`}
                  ref={kitapRef}
                  style={{ width: cift ? olcu.pw * 2 : olcu.pw, height: olcu.ph }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={birakis}
                  onPointerCancel={birakis}
                  onPointerLeave={onPointerLeave}
                >
                  <div className="ko-golge" aria-hidden="true" />
                  {cift ? (
                    <>
                      {sayfa(konum, 'sol')}
                      {sayfa(konum + 1, 'sag')}
                    </>
                  ) : (
                    sayfa(konum, 'sol')
                  )}
                  <div className="ko-katman" ref={katmanRef} aria-hidden="true" />
                </div>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon ko-ok i" onClick={() => void cevir(true)} disabled={!ileriVar || donuyor} aria-label="Sonraki sayfa">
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
        </>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Aşama 472: NORMAL GÖRÜNÜM — sayfalar alt alta; yalnız ekrana yakın sayfaların resmi çizilir (uzun belgede de hafif).
// ---------------------------------------------------------------------------
const NormalGorunum: React.FC<{
  sayfaSayisi: number;
  oran: number;
  resimler: Map<number, Resim>;
  sayfaResmi: (n: number, en?: number) => Promise<string | null>;
  baslangic: number;
  onOdak: (n: number) => void;
}> = ({ sayfaSayisi, oran, resimler, sayfaResmi, baslangic, onOdak }) => {
  const kapRef = useRef<HTMLDivElement>(null);
  const [en, setEn] = useState(0);
  const [gorunen, setGorunen] = useState<Set<number>>(() => new Set([baslangic]));
  const [odak, setOdak] = useState(baslangic);

  useLayoutEffect(() => {
    const el = kapRef.current;
    if (!el) return;
    const hesap = () => setEn(Math.max(200, Math.min(el.clientWidth - 32, 860)));
    hesap();
    const ro = new ResizeObserver(hesap);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // açılışta kitapta kalınan sayfaya gelinir
  useLayoutEffect(() => {
    if (!en) return;
    kapRef.current?.querySelector<HTMLElement>(`[data-sayfa="${baslangic}"]`)?.scrollIntoView({ block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [en > 0]);

  // ekrana yakın sayfalar (800 px önden)
  useEffect(() => {
    const kap = kapRef.current;
    if (!kap || !en) return;
    const io = new IntersectionObserver(
      (girdiler) =>
        setGorunen((eski) => {
          const yeni = new Set(eski);
          girdiler.forEach((g) => {
            const n = Number((g.target as HTMLElement).dataset.sayfa);
            if (g.isIntersecting) yeni.add(n);
            else yeni.delete(n);
          });
          return yeni;
        }),
      { root: kap, rootMargin: '800px 0px' }
    );
    kap.querySelectorAll('[data-sayfa]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [en, sayfaSayisi]);

  useEffect(() => {
    gorunen.forEach((n) => void sayfaResmi(n, en));
  }, [gorunen, en, sayfaResmi]);

  // okunan sayfa (ekranın ortasındaki) alt satırda ve kitaba dönüşte
  const kaydir = () => {
    const kap = kapRef.current;
    if (!kap) return;
    const orta = kap.getBoundingClientRect().top + kap.clientHeight / 2;
    let enYakin = odak;
    let fark = Infinity;
    kap.querySelectorAll<HTMLElement>('[data-sayfa]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const f = Math.abs((r.top + r.bottom) / 2 - orta);
      if (f < fark) {
        fark = f;
        enYakin = Number(el.dataset.sayfa);
      }
    });
    if (enYakin !== odak) {
      setOdak(enYakin);
      onOdak(enYakin);
    }
  };

  return (
    <>
      <div className="ko-normal" ref={kapRef} onScroll={kaydir}>
        {en > 0 &&
          Array.from({ length: sayfaSayisi }, (_, i) => {
            const n = i + 1;
            const r = gorunen.has(n) ? resimler.get(n)?.url : undefined;
            return (
              <div key={n} className="ko-n-sayfa" data-sayfa={n} style={{ width: en, height: Math.round(en * oran) }}>
                {r ? <img src={r} alt={`Sayfa ${n}`} loading="lazy" draggable={false} /> : <span className="ko-bekle" aria-hidden="true" />}
              </div>
            );
          })}
      </div>
      <div className="ko-alt">
        <span aria-live="polite" className="tabular-nums">
          Sayfa {odak} / {sayfaSayisi}
        </span>
        <span className="ko-serit-cubuk" aria-hidden="true">
          <i style={{ transform: `scaleX(${odak / sayfaSayisi})` }} />
        </span>
      </div>
    </>
  );
};

export default KitapOkuyucu;
