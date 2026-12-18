import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ClipboardList } from 'lucide-react';
import { dataService } from '../../services/dataService';
import { teacherNavFor, MENU_GRUPLARI, MENU_SIRASI, type MenuGrupId, type TeacherNavItem } from './navItems';
import type { Tone } from '../ui/kit';
import { altSayfaGrubu, type AltSayfa } from './altSayfalar';
import type { Teacher, TeacherTabType } from '../../types';
import './solMenu.css';

// ============================================================================
// Aşama 260: SOL SİMGE MENÜ — her oturumun (öğretmen, idare, yönetici, öğrenci) her bölümünde aynı menü.
// Ana sayfalar kendi kabuğunda (AnaSayfaKabuk) aynı öğelerle çizer; diğer bütün sayfalarda bu bileşen ekranın solunda
// sabit durur. Aşama 438: simgenin altında kısa ad (Etüt, Ödev…); ad hep göründüğü için hayalet etiket kaldırıldı.
// Öğeler tek kaynaktan gelir (ogretmenMenuOgeleri / öğrenci listesi): kapalı bölüm hiçbir yerde görünmez.
// 900 px ve altında gizlenir; orada üst sıra (tablet) ve alt menü (telefon) çalışır.
// Aşama 448: alt sayfası olan simgeye tıklanınca menü sağa genişler (sayfanın üstüne açılır, içerik yerinden oynamaz);
// alt sayfalar düğmenin hemen altında açılır. Sayfadaki sekme düğmeleri kaldırıldı; alt sayfa yalnız menüden seçilir.
// ============================================================================

/** Aşama 448: alt sayfa grubu (menü açılınca hesaplanır) */
export interface AkAltGrup {
  liste: AltSayfa[];
  secili: string | null; // bu bölüm açıksa seçili alt sayfa
  sec: (id: string) => void;
}

/** Menü öğesi (ana sayfa kabuğu ve sol menü ortak). sep = öncesine ayraç */
export interface AkMenuOge {
  id: string;
  title: string;
  kisa?: string; // Aşama 438: simgenin altındaki kısa ad (yoksa title)
  icon: React.ComponentType;
  badge?: number;
  current?: boolean;
  sep?: boolean;
  onClick: () => void;
  alt?: () => AkAltGrup | null; // Aşama 448: iki ve daha çok alt sayfası varsa
  aciklama?: string; // Aşama 457: telefon "Diğer" levhasında alt yazı
  tone?: Tone; // Aşama 457: telefon "Diğer" levhasında simge rengi
  uyari?: boolean; // Aşama 776: bekleyen iş düğmesi (turuncu simge kutusu)
  rozetAd?: string; // Aşama 776: ekran okuyucuda rozetin anlamı (varsayılan "yeni")
}

/** Aşama 776: alınmamış yoklama varsa "Ders"in hemen altına "Yoklama" düğmesi (yalnız masaüstü sol menü ve ana sayfa
 *  şeridi; tablet üst sırası ve telefon alt menüsü değişmez). Sayı 0 iken düğme yok. */
export function yoklamaOgesiEkle(ogeler: AkMenuOge[], sayi: number, onClick: () => void): AkMenuOge[] {
  if (sayi <= 0) return ogeler;
  const oge: AkMenuOge = { id: 'yoklama', title: 'Yoklama al', kisa: 'Yoklama', icon: ClipboardList, badge: sayi, rozetAd: 'bekliyor', uyari: true, onClick };
  let i = ogeler.findIndex((o) => o.id === 'g_ders' || o.id === 'grades' || o.id === 'haftam');
  if (i < 0) i = ogeler.findIndex((o) => o.id === 'home');
  const out = ogeler.slice();
  out.splice(i + 1, 0, oge);
  return out;
}

/** Aşama 448: öğretmen sekmesinin alt sayfa grubu (menü, tablet üst sırası ve telefon alt menüsü ortak) */
export function ogretmenAltGrubu(tab: TeacherTabType, aktif: TeacherTabType | undefined, onNavigate: (tab: TeacherTabType) => void): AkAltGrup | null {
  const g = altSayfaGrubu(tab);
  if (!g) return null;
  return {
    liste: g.liste,
    secili: tab === aktif ? g.secili : null,
    sec: (id) => {
      g.sec(id); // önce istek, sonra bölüm: sayfa açılırken istenen alt sayfayla açılır
      if (tab !== aktif) onNavigate(tab);
      window.scrollTo({ top: 0 });
    },
  };
}

/** Öğretmen / idare / yönetici menüsü. Aşama 457: bölümler konu gruplarında (navItems MENU_GRUPLARI / MENU_SIRASI);
 *  sol menü, ana sayfa kabuğu, tablet üst sırası ve telefon alt menüsü aynı listeyi kullanır. */
export function ogretmenMenuOgeleri(
  currentTeacher: Teacher | null,
  aktif: TeacherTabType,
  onNavigate: (tab: TeacherTabType) => void,
  unreadMessages = 0
): AkMenuOge[] {
  const isAdmin = dataService.isTeacherAdmin(currentTeacher);
  const items = teacherNavFor((tab) => (tab === 'user_management' ? isAdmin && dataService.canUseTab(tab) : dataService.canUseTab(tab)));
  const acik = new Map(items.map((i) => [i.id, i]));
  const git = (tab: TeacherTabType) => {
    onNavigate(tab);
    window.scrollTo({ top: 0 });
  };
  const bolumOgesi = (i: TeacherNavItem): AkMenuOge => ({
    id: i.id,
    title: i.title,
    kisa: i.kisa,
    icon: i.icon as React.ComponentType,
    badge: i.id === 'messages' ? unreadMessages : undefined,
    current: i.id === aktif,
    onClick: () => git(i.id),
    alt: () => ogretmenAltGrubu(i.id, aktif, onNavigate),
    aciklama: i.description,
    tone: i.tone,
  });
  const out: AkMenuOge[] = [];
  const kullanilan = new Set<string>();
  for (const s of MENU_SIRASI) {
    const grup = MENU_GRUPLARI[s as MenuGrupId];
    if (!grup) {
      const i = acik.get(s as TeacherTabType);
      if (i) out.push(bolumOgesi(i));
      kullanilan.add(s);
      continue;
    }
    grup.bolumler.forEach((b) => kullanilan.add(b));
    const bs = grup.bolumler.map((b) => acik.get(b)).filter((x): x is TeacherNavItem => !!x);
    if (bs.length === 0) continue; // bütün bölümleri kapalı grup hiç çizilmez
    if (bs.length === 1) {
      out.push(bolumOgesi(bs[0])); // tek bölüm kaldı: grup açılmaz, bölüm kendi adıyla doğrudan gider
      continue;
    }
    const ids = bs.map((b) => b.id);
    out.push({
      id: grup.id,
      title: grup.title,
      kisa: grup.kisa,
      icon: grup.icon as React.ComponentType,
      badge: ids.includes('messages') ? unreadMessages : undefined,
      current: ids.includes(aktif),
      onClick: () => git(ids[0]),
      alt: () => grupAltListesi(bs, aktif, onNavigate),
      aciklama: grup.description,
      tone: 'brand',
    });
  }
  // sırada yazılmamış yeni bölüm kaybolmasın: sona eklenir
  items.filter((i) => !kullanilan.has(i.id)).forEach((i) => out.push(bolumOgesi(i)));
  // Yönetim en altta, öncesinde ayraç
  const y = out.findIndex((o) => o.id === 'user_management');
  if (y > 0) out[y] = { ...out[y], sep: true };
  return out;
}

/** Aşama 457: grubun açılan listesi — bölüm başlığı + alt sayfaları; alt sayfası olmayan bölüm tek satır.
 *  Satır kimliği "bölüm:altSayfa" (alt sayfasız bölümde "bölüm:"). */
function grupAltListesi(bs: TeacherNavItem[], aktif: TeacherTabType, onNavigate: (tab: TeacherTabType) => void): AkAltGrup {
  const liste: AltSayfa[] = [];
  const altlar = new Map<string, AkAltGrup>();
  let secili: string | null = null;
  for (const b of bs) {
    const g = ogretmenAltGrubu(b.id, aktif, onNavigate);
    if (g) {
      altlar.set(b.id, g);
      liste.push({ id: `#${b.id}`, title: b.title, baslik: true });
      g.liste.forEach((x) => liste.push({ id: `${b.id}:${x.id}`, title: x.title, yeni: x.yeni })); // Aşama 732: sayı da taşınır
      if (g.secili) secili = `${b.id}:${g.secili}`;
    } else {
      liste.push({ id: `${b.id}:`, title: b.title, tek: true });
      if (b.id === aktif) secili = `${b.id}:`;
    }
  }
  return {
    liste,
    secili,
    sec: (id) => {
      const k = id.indexOf(':');
      const tab = id.slice(0, k) as TeacherTabType;
      const alt = id.slice(k + 1);
      const g = altlar.get(tab);
      if (g && alt) g.sec(alt);
      else {
        onNavigate(tab);
        window.scrollTo({ top: 0 });
      }
    },
  };
}

const rozetYaz = (b?: number) => (b && b > 0 ? (b > 99 ? '99+' : String(b)) : '');

/** Aşama 732: alt sayfa adı + bekleyen sayısı "Gelen Mesajlar (3)". Sol menü, tablet ve telefon menüleri ortak kullanır */
export const AltSayfaAdi: React.FC<{ a: AltSayfa }> = ({ a }) => {
  const n = rozetYaz(a.yeni?.());
  return (
    // tek satır içi kutu: düğmelerin flex boşluğu ad ile sayı arasına girmez, her menüde aynı aralık
    <span>
      {a.title}
      {n && <span className="tnum">{` (${n})`}</span>}
    </span>
  );
};
/** Aşama 732: bekleyen varsa satır işareti (renk CSS'te) */
export const altYeniVar = (a: AltSayfa) => (a.yeni?.() || 0) > 0;

/** Simge düğmeleri (simge kutusu + rozet + altında kısa ad). Kabuk ve sol menü aynı çizimi kullanır */
export const SolMenuDugmeleri: React.FC<{ ogeler: AkMenuOge[]; idOnEk?: string }> = ({ ogeler, idOnEk = 'sol-menu' }) => {
  const [acik, setAcik] = useState<string | null>(null); // Aşama 448: genişleyen menüde açık grup
  const kapat = useCallback(() => setAcik(null), []);
  return (
    <>
      {ogeler.map((m) => {
        const Icon = m.icon;
        const badge = rozetYaz(m.badge);
        const altVar = !!m.alt?.();
        return (
          <React.Fragment key={m.id}>
            {m.sep && <span className="sep" aria-hidden="true" />}
            <button
              type="button"
              id={`${idOnEk}-${m.id}`}
              aria-label={badge ? `${m.title} (${badge} ${m.rozetAd || 'yeni'})` : m.title}
              aria-current={m.current ? 'page' : undefined}
              data-uyari={m.uyari || undefined}
              aria-haspopup={altVar ? 'true' : undefined}
              aria-expanded={altVar ? acik === m.id : undefined}
              title={m.kisa && m.kisa !== m.title ? m.title : undefined}
              onClick={() => {
                if (altVar) setAcik(m.id);
                else if (!m.current) m.onClick();
              }}
            >
              <span className="ikon">
                <Icon />
                {badge && (
                  <span className="badge tnum" aria-hidden="true">
                    {badge}
                  </span>
                )}
              </span>
              <span className="ad" aria-hidden="true">
                {m.kisa || m.title}
              </span>
            </button>
          </React.Fragment>
        );
      })}
      {acik && <SolMenuGenis ogeler={ogeler} ilkGrup={acik} idOnEk={idOnEk} onKapat={kapat} />}
    </>
  );
};

// ---------------------------------------------------------------------------
// Aşama 448: GENİŞLEYEN MENÜ. Menünün üstüne açılır (sayfa yeniden dizilmez). Satırlar menüdeki düğmelerle aynı
// yükseklikte ölçülerek dizilir; simgeler yerinden kıpırdamaz, tam ad sağda belirir, alt sayfalar düğmenin altında açılır.
// Animasyonlar yalnız transform + opacity (Web Animations); hareket azaltma açıksa animasyon yok.
// ---------------------------------------------------------------------------
const EGRI = 'cubic-bezier(.22,1,.36,1)';
const YAY = 'cubic-bezier(.34,1.56,.64,1)';
const azalt = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const anim = (el: Element | null | undefined, kare: Keyframe[], o: KeyframeAnimationOptions) => {
  if (!el || azalt() || typeof (el as HTMLElement).animate !== 'function') return null;
  return (el as HTMLElement).animate(kare, o);
};

interface Olcu {
  sol: number;
  ust: number;
  boy: number;
  en: number; // menünün eni (simge sütunu)
  ikonUst: number;
  ikonBoy: number;
  kaydir: number;
  satir: Array<{ ust: number; boy: number }>; // her öğenin menüdeki yeri (kaydırma dahil)
  svg: number; // Aşama 752: simge çiziminin boyu (katman artık menünün içinde değil, ölçüyle aynı kalır)
  hedef: HTMLElement; // Aşama 752: katmanın çizildiği yer (menünün dışı)
}

function olc(ogeler: AkMenuOge[], idOnEk: string): Olcu | null {
  const ilk = document.getElementById(`${idOnEk}-${ogeler[0]?.id}`);
  const nav = ilk?.closest('nav');
  const kap = ilk?.parentElement;
  if (!ilk || !nav || !kap) return null;
  const n = nav.getBoundingClientRect();
  const k = kap.getBoundingClientRect();
  const ikon = ilk.querySelector('.ikon')?.getBoundingClientRect();
  const svg = ilk.querySelector('.ikon svg')?.getBoundingClientRect();
  const b0 = ilk.getBoundingClientRect();
  // katman menünün kaydırılan iç kutusuyla hizalanır (ana sayfa kabuğunda iç kutu yapışkandır)
  // Aşama 448b: sayfa kaydırılınca iç kutunun üstü ekranın dışına taşar (k.top < 0). Katman ekranın üstünden başlar;
  // taşan kısım kadar katmanın listesi de kaydırılır ki satırlar ekrandaki düğmelerle aynı yerde dursun.
  const ust = Math.max(k.top, 0);
  return {
    sol: n.left,
    ust,
    boy: Math.min(k.bottom, window.innerHeight) - ust,
    en: n.width,
    ikonUst: ikon ? ikon.top - b0.top : 2,
    ikonBoy: ikon ? ikon.height : 44,
    kaydir: kap.scrollTop + (ust - k.top),
    svg: svg?.width || 20,
    // Aşama 752: katman menünün kaydırılan iç kutusunun (overflow-y: auto) İÇİNDE çizilirse Safari onu o kutunun
    // sınırında keser: menü genişleyince yalnız simge eni kalır, adlar ve alt sayfalar görünmez, sayfa kararmaz.
    // Katman menünün dışına, menüyü taşıyan kaba çizilir (ana sayfada .ak kabuğu: renk değişkenleri ondan gelir).
    hedef: nav.parentElement || document.body,
    satir: ogeler.map((m) => {
      const r = document.getElementById(`${idOnEk}-${m.id}`)?.getBoundingClientRect();
      return { ust: r ? r.top - k.top + kap.scrollTop : 0, boy: r ? r.height : 0 };
    }),
  };
}

const SolMenuGenis: React.FC<{ ogeler: AkMenuOge[]; ilkGrup: string; idOnEk: string; onKapat: () => void }> = ({ ogeler, ilkGrup, idOnEk, onKapat }) => {
  const [olcu] = useState(() => olc(ogeler, idOnEk));
  const [grup, setGrup] = useState<string | null>(ilkGrup);
  const [gruplar] = useState(() => new Map(ogeler.map((m) => [m.id, m.alt?.() || null])));
  const kok = useRef<HTMLDivElement>(null);
  const liste = useRef<HTMLDivElement>(null);
  const kapaniyor = useRef(false);
  const onceYer = useRef<Map<string, number> | null>(null);
  const eskiGrup = useRef<{ el: HTMLElement; ust: number } | null>(null);
  // Aşama 572: uzun listede kaydırma ipucu. Liste her zaman kaydırılabilir (alt boşluk, 448b), bu yüzden ölçü
  // scrollHeight'tan değil, ilk ve son satırın görünür alana göre yerinden alınır.
  const [ipucu, setIpucu] = useState({ ust: false, alt: false });
  const ipucuGuncelle = useCallback(() => {
    const l = liste.current;
    const satirlar = l?.querySelectorAll<HTMLElement>('.smg-liste-in > [data-satir]');
    if (!l || !satirlar?.length) return;
    const ilk = satirlar[0], son = satirlar[satirlar.length - 1];
    const ust = ilk.offsetTop < l.scrollTop - 4;
    const alt = son.offsetTop + son.offsetHeight > l.scrollTop + l.clientHeight + 4;
    setIpucu((o) => (o.ust === ust && o.alt === alt ? o : { ust, alt }));
  }, []);

  // açılış: yaprak soldan kayar, adlar belirir; açılan grubun ilk satırı odaklanır
  useLayoutEffect(() => {
    const el = kok.current;
    if (!el || !olcu) return;
    if (liste.current) liste.current.scrollTop = olcu.kaydir;
    const yaprak = el.querySelector('.smg-yaprak');
    const fark = el.getBoundingClientRect().width - olcu.en;
    anim(yaprak, [{ transform: `translateX(${-fark}px)` }, { transform: 'translateX(0)' }], { duration: 480, easing: YAY });
    el.querySelectorAll('.smg-ad').forEach((a) => anim(a, [{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 60, easing: EGRI, fill: 'backwards' }));
    anim(el.querySelector('.smg-perde'), [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: EGRI });
    grupGir(el.querySelector('.smg-alt'));
    const btn = el.querySelector<HTMLElement>(`[data-oge="${ilkGrup}"]`);
    btn?.focus({ preventScroll: true });
    // açılan grup görünür kalsın
    const g = el.querySelector('.smg-alt');
    if (g && liste.current) {
      const r = g.getBoundingClientRect(), k = liste.current.getBoundingClientRect();
      if (r.bottom > k.bottom) liste.current.scrollBy({ top: r.bottom - k.bottom + 12, behavior: azalt() ? 'auto' : 'smooth' });
    }
    ipucuGuncelle(); // Aşama 572
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // grup değişince: eski grup yerinde söner, alttaki satırlar kayar (FLIP), yeni grup iner
  useLayoutEffect(() => {
    const el = kok.current;
    const once = onceYer.current;
    if (!el || !once) return;
    onceYer.current = null;
    const eski = eskiGrup.current;
    eskiGrup.current = null;
    if (eski) {
      eski.el.style.top = `${eski.ust}px`;
      el.querySelector('.smg-liste-in')?.appendChild(eski.el);
      anim(eski.el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px) scale(.985)' }], { duration: 180, easing: EGRI, fill: 'forwards' });
      window.setTimeout(() => eski.el.remove(), 200);
    }
    el.querySelectorAll<HTMLElement>('[data-satir]').forEach((s) => {
      const d = (once.get(s.dataset.satir!) ?? s.offsetTop) - s.offsetTop;
      if (Math.abs(d) > 0.5) anim(s, [{ transform: `translateY(${d}px)` }, { transform: 'translateY(0)' }], { duration: 440, easing: EGRI });
    });
    grupGir(el.querySelector('.smg-alt'));
    ipucuGuncelle();
    const t = window.setTimeout(ipucuGuncelle, 460); // satır kayması bitince yeniden
    return () => window.clearTimeout(t);
  }, [grup, ipucuGuncelle]);

  const grupDegis = (id: string | null) => {
    const el = kok.current;
    if (el) {
      onceYer.current = new Map([...el.querySelectorAll<HTMLElement>('[data-satir]')].map((s) => [s.dataset.satir!, s.offsetTop]));
      const g = el.querySelector<HTMLElement>('.smg-alt');
      if (g && !azalt()) {
        const kopya = g.cloneNode(true) as HTMLElement;
        kopya.removeAttribute('id');
        kopya.setAttribute('aria-hidden', 'true');
        kopya.inert = true;
        kopya.classList.add('smg-hayalet');
        eskiGrup.current = { el: kopya, ust: g.offsetTop };
      }
    }
    setGrup(id);
  };

  const kapat = useCallback(
    (odakGeri: boolean) => {
      if (kapaniyor.current) return;
      kapaniyor.current = true;
      const el = kok.current;
      const bitir = () => {
        onKapat();
        if (odakGeri) document.getElementById(`${idOnEk}-${grup || ilkGrup}`)?.focus({ preventScroll: true });
      };
      if (!el || !olcu || azalt()) return bitir();
      const fark = el.getBoundingClientRect().width - olcu.en;
      el.querySelectorAll('.smg-ad, .smg-alt').forEach((a) => anim(a, [{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: EGRI, fill: 'forwards' }));
      anim(el.querySelector('.smg-perde'), [{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: EGRI, fill: 'forwards' });
      anim(el.querySelector('.smg-yaprak'), [{ transform: 'translateX(0)' }, { transform: `translateX(${-fark}px)` }], { duration: 260, easing: EGRI, fill: 'forwards' });
      window.setTimeout(bitir, 250);
    },
    [olcu, onKapat, idOnEk, grup, ilkGrup]
  );

  // Aşama 570: menü açıkken öğe listesi değişirse (bölüm canlı açılıp kapanınca) ölçüler eskir; katman kapanır.
  // Eskiden yeni öğenin ölçüsü olmadığı için çizim hata verip sayfayı düşürebiliyordu.
  const imza = ogeler.map((m) => m.id).join('|');
  const [ilkImza] = useState(imza);
  useEffect(() => {
    if (imza !== ilkImza) kapat(false);
  }, [imza, ilkImza, kapat]);

  // dışarı tıklama ve Esc
  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        kapat(true);
      }
    };
    const kaydir = () => kapat(false);
    const disari = (e: PointerEvent) => {
      if (kok.current && !kok.current.contains(e.target as Node)) kapat(false);
    };
    document.addEventListener('keydown', tus, true);
    document.addEventListener('pointerdown', disari, true);
    window.addEventListener('resize', kaydir);
    return () => {
      document.removeEventListener('keydown', tus, true);
      document.removeEventListener('pointerdown', disari, true);
      window.removeEventListener('resize', kaydir);
    };
  }, [kapat]);

  if (!olcu) return null;

  const satirTikla = (m: AkMenuOge) => {
    const g = gruplar.get(m.id);
    if (!g) {
      kapat(false);
      if (!m.current) m.onClick();
      return;
    }
    if (grup === m.id) kapat(true);
    else grupDegis(m.id);
  };

  // ↑↓ gezinme, → grubu aç / ilk alt sayfa, ← gruptan bölüme dön
  const tus = (e: React.KeyboardEvent) => {
    const el = kok.current;
    if (!el) return;
    const odaklar = [...el.querySelectorAll<HTMLElement>('.smg-liste-in > [data-satir] > button, .smg-alt:not(.smg-hayalet) button')];
    const i = odaklar.indexOf(document.activeElement as HTMLElement);
    const ust = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-satir]');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      odaklar[(i + (e.key === 'ArrowDown' ? 1 : -1) + odaklar.length) % odaklar.length]?.focus();
    } else if (e.key === 'ArrowRight' && ust && (document.activeElement as HTMLElement).dataset.oge) {
      const id = ust.dataset.satir!;
      if (!gruplar.get(id)) return;
      e.preventDefault();
      if (grup !== id) grupDegis(id);
      window.setTimeout(() => el.querySelector<HTMLElement>(`#smg-alt-${idOnEk}-${id} button`)?.focus(), 40);
    } else if (e.key === 'ArrowLeft' && (document.activeElement as HTMLElement)?.closest('.smg-alt')) {
      e.preventDefault();
      ust?.querySelector<HTMLElement>('[data-oge]')?.focus();
    }
  };

  return createPortal(
    <div
      ref={kok}
      className="smg"
      style={{ left: olcu.sol, top: olcu.ust, height: olcu.boy, ['--smg-en' as string]: `${olcu.en}px`, ['--smg-ikon' as string]: `${olcu.ikonBoy}px`, ['--smg-ikon-ust' as string]: `${olcu.ikonUst}px`, ['--smg-svg' as string]: `${olcu.svg}px` }}
      onKeyDown={tus}
      onBlur={(e) => {
        if (!kapaniyor.current && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) kapat(false);
      }}
    >
      <div className="smg-perde" style={{ top: olcu.ust }} onPointerDown={() => kapat(false)} aria-hidden="true" />
      <div className="smg-yaprak" aria-hidden="true" />
      <div className="smg-liste" ref={liste} role="navigation" aria-label="Bölümler ve alt sayfalar" onScroll={ipucuGuncelle}>
        {/* alt boşluk: katman kısa kaldığında da liste taşan kısım kadar kaydırılabilsin (448b) */}
        <div className="smg-liste-in" style={{ paddingTop: olcu.satir[0]?.ust || 0, paddingBottom: olcu.boy }}>
          {ogeler.map((m, i) => {
            const Icon = m.icon;
            const g = gruplar.get(m.id);
            const yer = olcu.satir[i];
            if (!yer) return null; // Aşama 570: açılıştan sonra eklenen öğe (katman zaten kapanıyor)
            const bosluk = i === 0 ? 0 : yer.ust - (olcu.satir[i - 1].ust + olcu.satir[i - 1].boy);
            const badge = rozetYaz(m.badge);
            const acikMi = grup === m.id && !!g;
            return (
              <div key={m.id} data-satir={m.id} className={'smg-satir' + (m.current ? ' secili' : '')} style={{ marginTop: Math.max(0, bosluk) }}>
                <button
                  type="button"
                  data-oge={m.id}
                  className="smg-ust"
                  style={{ height: yer.boy }}
                  aria-current={m.current && !g ? 'page' : undefined}
                  aria-expanded={g ? acikMi : undefined}
                  aria-controls={g ? `smg-alt-${idOnEk}-${m.id}` : undefined}
                  aria-label={badge ? `${m.title} (${badge} ${m.rozetAd || 'yeni'})` : m.title}
                  data-uyari={m.uyari || undefined}
                  onClick={() => satirTikla(m)}
                >
                  <span className="smg-sol">
                    <span className="ikon">
                      <Icon />
                      {badge && (
                        <span className="badge tnum" aria-hidden="true">
                          {badge}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="smg-ad" aria-hidden="true">
                    <span className="smg-tam">{m.title}</span>
                    {g && <ChevronDown className="smg-ok" />}
                  </span>
                </button>
                {acikMi && g && (
                  <ul className="smg-alt" id={`smg-alt-${idOnEk}-${m.id}`} aria-label={m.title}>
                    {g.liste.map((a) =>
                      a.baslik ? (
                        // Aşama 457: menü grubunda bölüm başlığı
                        <li key={a.id} className="smg-bas" aria-hidden="true">
                          {a.title}
                        </li>
                      ) : (
                      <li key={a.id} className={a.tek ? 'smg-tek' : undefined}>
                        <button
                          type="button"
                          aria-current={g.secili === a.id ? 'page' : undefined}
                          data-yeni={altYeniVar(a) || undefined}
                          onClick={() => {
                            kapat(false);
                            if (g.secili !== a.id) g.sec(a.id);
                          }}
                        >
                          <AltSayfaAdi a={a} />
                        </button>
                      </li>
                      )
                    )}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {/* Aşama 572: listenin üstünde / altında görünmeyen satır varsa kenarda yumuşak geçiş */}
      <div className="smg-ipucu ust" data-on={ipucu.ust || undefined} aria-hidden="true" />
      <div className="smg-ipucu alt" data-on={ipucu.alt || undefined} aria-hidden="true" />
    </div>,
    olcu.hedef
  );
};

// açılan grup: zemin hafifçe iner, satırlar sırayla gelir
function grupGir(ul: Element | null) {
  if (!ul) return;
  anim(ul, [{ opacity: 0, transform: 'translateY(-6px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: EGRI });
  [...ul.children].forEach((li, i) => anim(li, [{ opacity: 0, transform: 'translateY(-5px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 60 + i * 30, easing: EGRI, fill: 'backwards' }));
}

/** Üst menünün yüksekliği (sol menü onun hemen altından başlar) */
function useUstMenuYuksekligi() {
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const set = () => document.documentElement.style.setProperty('--sol-menu-ust', `${Math.round(header.getBoundingClientRect().height)}px`);
    set();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(set);
    ro.observe(header);
    return () => ro.disconnect();
  }, []);
}

/** Ekranın solunda sabit simge menü (ana sayfa dışındaki bütün sayfalar) */
export const SolMenu: React.FC<{ ogeler: AkMenuOge[] }> = ({ ogeler }) => {
  useUstMenuYuksekligi();
  // içerik menünün sağından başlasın: sayfa kökü işaretlenir (yalnız 901 px ve üstünde etkili)
  useEffect(() => {
    document.documentElement.classList.add('sol-menu-var');
    return () => document.documentElement.classList.remove('sol-menu-var');
  }, []);
  if (ogeler.length === 0) return null;
  return (
    <nav className="sol-menu" aria-label="Bölümler" id="sol-menu">
      <div className="sol-menu-in">
        <SolMenuDugmeleri ogeler={ogeler} />
      </div>
    </nav>
  );
};

export default SolMenu;
