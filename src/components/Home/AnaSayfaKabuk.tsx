import React, { useEffect, useRef } from 'react';
import { Check, Minus } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { ogretmenMenuOgeleri, SolMenuDugmeleri, yoklamaOgesiEkle, type AkMenuOge } from '../Layout/SolMenu';
import { useBekleyenYoklamaSayisi, yoklamaIste } from '../../lib/bekleyenYoklama'; // Aşama 776 // Aşama 260: ortak sol menü
import type { Teacher, TeacherTabType } from '../../types';
import { baslikYaz } from '../../lib/baslik'; // Aşama 331
import { useEverTrue } from '../../lib/lazyLoad'; // Aşama 689
import './anaSayfaKabuk.css';
import './odakKabuk.css'; // Aşama 246

// ============================================================================
// Aşama 244: ANA SAYFA KABUĞU (yönetici ana sayfaları: sistem sahibi, kurum yöneticisi)
// Taslak "Koyu panel + kâğıt": solda yalnız simge menü (üzerine gelince hayalet etiket), ortada koyu panel, sağda kâğıt.
// Aşama 246: tema="odak" (müdür, müdür yrd., öğretmen): Odak renkleri, açık menü şeridi, koyu panel yok, içerik ortada (en çok 1240 px).
// Menü, üst menüyle AYNI listedir (teacherNavFor + canUseTab): kapalı bölüm burada da görünmez.
// Telefonda (900 px altı) sol menü gizlenir; alttaki menü çalışmaya devam eder.
// ============================================================================

// Aşama 299: başlık ve rakam yazı tipi (Instrument Serif) sitenin kendisinden gelir (src/index.css @font-face); Google'a istek gitmez.

/** Panelin arkasındaki silik halkalar (taslaktaki gibi) */
export const AkHalkalar: React.FC = () => (
  <svg className="rings" width="520" height="520" viewBox="0 0 520 520" fill="none" aria-hidden="true">
    {[250, 200, 150, 100].map((r) => (
      <circle key={r} cx="260" cy="260" r={r} stroke="#9fd8bd" />
    ))}
  </svg>
);

/** "Perşembe · 12 Kasım" (Türkiye saati) */
export const akTarih = (d = new Date()) => {
  const gun = d.toLocaleDateString('tr-TR', { weekday: 'long', timeZone: 'Europe/Istanbul' });
  const tarih = d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'Europe/Istanbul' });
  return `${gun} · ${tarih}`;
};

/** "Günaydın" / "İyi günler" / "İyi akşamlar" ve "Mustafa Bey" (cinsiyet kayıtlı değilse yalnız ad) */
/** Aşama 404: boş durum simgesi — bütün ana sayfalarda aynı (eskiden yazı karakteri "✓" ya da hiç simge yoktu).
 *  notr: "henüz kayıt yok" gibi iyi/kötü olmayan durumlar (yeşil onay yanıltmasın) */
export const OkIsareti: React.FC<{ notr?: boolean }> = ({ notr }) => (
  <i aria-hidden="true" className={notr ? 'notr' : undefined}>
    {notr ? <Minus /> : <Check />}
  </i>
);

export const akSelam = (t?: Teacher | null) => {
  const saat = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Istanbul' }));
  const selam = saat < 12 ? 'Günaydın' : saat < 18 ? 'İyi günler' : 'İyi akşamlar';
  const ad = (t?.name || '').trim().split(/\s+/)[0] || '';
  const hitap = t?.gender === 'E' ? ' Bey' : t?.gender === 'K' ? ' Hanım' : '';
  return { selam, ad: ad ? ad + hitap : '' };
};

/** Baş harfler (ör. "Bilir Koleji" → "BK") */
export const akBasHarf = (s: string) =>
  s
    .trim()
    .split(/\s+/)
    .map((w) => w[0] || '')
    .slice(0, 2)
    .join('')
    .toLocaleUpperCase('tr-TR');

/** Aşama 253: öğretmen menüsü yerine verilen menü (öğrenci ana sayfası). Aşama 260: tanım ortak sol menüde */
export type { AkMenuOge };

interface Props {
  currentTeacher: Teacher | null;
  /** Aşama 253: verilirse sol menüde öğretmen bölümleri yerine bu liste çizilir */
  menu?: AkMenuOge[];
  unreadMessages?: number;
  onNavigate: (tab: TeacherTabType) => void;
  /** Koyu panel (yönetici teması). Odak temasında kullanılmaz. */
  panelLabel?: string;
  panel?: React.ReactNode;
  /** 'yonetici' (vars.): kâğıt + koyu panel · 'odak': Odak renkleri, panelsiz */
  tema?: 'yonetici' | 'odak';
  /** Sayfaya özel ek sınıf (taslağa özgü küçük farklar için) */
  sinif?: string;
  children: React.ReactNode;
  /** Sağdan açılan iş paneli gibi kabuğun renklerini kullanan katmanlar */
  overlay?: React.ReactNode;
}

export const AnaSayfaKabuk: React.FC<Props> = ({ currentTeacher, menu, unreadMessages = 0, onNavigate, panelLabel, panel, tema = 'yonetici', sinif, children, overlay }) => {
  const rootRef = useRef<HTMLDivElement>(null);

  // Aşama 611: yönetici sayfası (sistem sahibi, kurum yöneticisi) açıkken kök öğeye işaret: gece paleti üst çubuk ve alt bilgi
  // dahil yeşil aileye geçer (anaSayfaKabuk.css). :has() yerine sınıf: büyük sayfalarda stil hesabı yükü olmasın.
  useEffect(() => {
    if (tema === 'odak') return;
    const kok = document.documentElement;
    kok.classList.add('yonetici-sayfa');
    return () => kok.classList.remove('yonetici-sayfa');
  }, [tema]);

  // Sol menü ve panel üst menünün hemen altında sabit durur: üst menünün yüksekliği ölçülür (kurum şeridi vb. dahil)
  // Aşama 460: alt bilginin yüksekliği de ölçülür (--ak-alt): sayfanın sonunda yapışkan menü alt bilgi kadar yukarı itilip
  // ilk simge üst menünün altına girmesin.
  useEffect(() => {
    const header = document.querySelector('header');
    const footer = document.querySelector('footer');
    const root = rootRef.current;
    if (!header || !root) return;
    const set = () => {
      root.style.setProperty('--ak-top', `${Math.round(header.getBoundingClientRect().height)}px`);
      root.style.setProperty('--ak-alt', `${footer ? Math.round(footer.getBoundingClientRect().height) : 0}px`);
    };
    set();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(set);
    ro.observe(header);
    if (footer) ro.observe(footer);
    return () => ro.disconnect();
  }, []);

  // Aşama 260: menü öğeleri bütün sayfalardaki sol menüyle aynı kaynaktan
  // Aşama 776: alınmamış yoklama varsa "Ders"in altında Yoklama (yalnız öğretmen ana sayfasında sayı > 0 olur)
  const yoklamaSayisi = useBekleyenYoklamaSayisi();
  const ogeler = menu || yoklamaOgesiEkle(ogretmenMenuOgeleri(currentTeacher, 'home', onNavigate, unreadMessages), yoklamaSayisi, yoklamaIste);

  return (
    <div className={(tema === 'odak' ? 'ak ak-odak' : 'ak') + (sinif ? ' ' + sinif : '')} ref={rootRef} id="ana-sayfa-kabuk">
      {/* Aşama 250: şerit ve koyu panel sayfanın sonuna kadar uzanır; içerikleri ekranda sabit kalır (yarıda kesik görünmez) */}
      <nav className="ak-rail" aria-label="Bölümler">
        <div className="ak-rail-in">
          <SolMenuDugmeleri ogeler={ogeler} idOnEk="ak-menu" />
        </div>
      </nav>
      {tema !== 'odak' && (
        <aside className="ak-panel" aria-label={panelLabel}>
          <div className="ak-panel-in" tabIndex={0}>
            <AkHalkalar />
            {panel}
          </div>
        </aside>
      )}
      {/* Aşama 766: dıştaki <main> (App) yeterli; iç içe main olmasın */}
      <div className="ak-main" tabIndex={-1}>{children}</div>
      {overlay}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Sağdan açılan iş paneli (kabuğun içinde çizilir; Esc ve arka plana tıklama kapatır, odak geri döner)
// ---------------------------------------------------------------------------
export const AkSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  locked?: boolean; // iş sürerken kapanmasın
  kicker: string;
  title: string;
  desc?: string;
  footer: React.ReactNode;
  children: React.ReactNode;
}> = ({ open, onClose, locked, kicker, title, desc, footer, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  // Aşama 689 (Sistem Hızı): panelin içi ilk açılışa kadar çizilmez (kapalı "Sınıfa Ata" paneli sınıfsız öğrenci
  // çoksa ana sayfaya her dönüşte binlerce satır çiziyordu). Bir kez açıldıktan sonra eskisi gibi yerinde kalır.
  const cizildi = useEverTrue(open);
  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>('.x')?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !locked) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      lastFocus.current?.focus?.();
    };
  }, [open, locked, onClose]);
  return (
    <>
      <div className={'ak-scrim' + (open ? ' on' : '')} onClick={() => !locked && onClose()} aria-hidden="true" />
      <div ref={ref} className={'ak-sheet' + (open ? ' on' : '')} role="dialog" aria-modal="true" aria-label={title} aria-hidden={!open}>
        <div className="sh-h">
          <div className="tt">
            <small>{kicker}</small>
            <h3>{baslikYaz(title)}</h3>
            {desc && <p>{desc}</p>}
          </div>
          <button type="button" className="x" aria-label="Kapat" onClick={onClose} disabled={locked}>
            ✕
          </button>
        </div>
        <div className="sh-b">{cizildi ? children : null}</div>
        <div className="sh-f">{cizildi ? footer : null}</div>
      </div>
    </>
  );
};
