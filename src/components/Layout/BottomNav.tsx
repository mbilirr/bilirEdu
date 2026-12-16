import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, Search, LogOut, X, ChevronDown } from 'lucide-react';
import { AltSayfaAdi, altYeniVar, ogretmenMenuOgeleri, type AkAltGrup, type AkMenuOge } from './SolMenu';
import type { TeacherTabType } from '../../types';
import { dataService } from '../../services/dataService';
import { BOTTOM_NAV_PRIMARY } from './navItems';
import { IconBox, OverlayLayer, cx } from '../ui/kit'; // Aşama 191: OverlayLayer
import { openCommandPalette } from './aramaPaleti'; // Aşama 597

// ============================================================================
// Aşama 448: ALT SAYFA SEÇİMİ (900 px ve altı). Sayfanın üstündeki sekme düğmeleri kaldırıldığı için alt sayfalara
// telefon ve tablette buradan gidilir: telefonda (767 px ve altı) alttan levha, tablette düğmenin hemen altında küçük
// liste. Esc, dışarı dokunma ve seçim kapatır; odak açan düğmeye döner. Hareket yalnız transform + opacity.
// ============================================================================
const azalt = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const AltSayfaMenusu: React.FC<{ baslik: string; grup: AkAltGrup; anchor: HTMLElement | null; onKapat: () => void }> = ({ baslik, grup, anchor, onKapat }) => {
  const [genis] = useState(() => !!window.matchMedia?.('(min-width: 768px)').matches);
  const kutu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = kutu.current;
    if (!el) return;
    if (!azalt() && typeof el.animate === 'function') {
      el.animate(
        genis ? [{ opacity: 0, transform: 'translateY(-4px) scale(.98)' }, { opacity: 1, transform: 'none' }] : [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }],
        { duration: genis ? 220 : 380, easing: 'cubic-bezier(.22,1,.36,1)' }
      );
    }
    (el.querySelector<HTMLElement>('[aria-current="page"]') || el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }, [genis]);
  useEffect(() => () => anchor?.focus({ preventScroll: true }), [anchor]);
  const r = anchor?.getBoundingClientRect();
  const en = 16 * 16; // w-64
  const konum = r ? { top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - en - 8)) } : { top: 64, left: 8 };
  const sec = (id: string) => {
    onKapat();
    if (grup.secili !== id) grup.sec(id);
  };
  // ↑↓ ile satırlar arasında gezinme
  const tus = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const d = [...(kutu.current?.querySelectorAll<HTMLElement>('button[data-alt]') || [])];
    const i = d.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    d[(i + (e.key === 'ArrowDown' ? 1 : -1) + d.length) % d.length]?.focus();
  };
  return createPortal(
    <div
      className={cx('fixed inset-0 z-(--z-cekmece)', !genis && 'bg-slate-950/50 backdrop-blur-[2px] flex items-end')}
      onMouseDown={(e) => e.target === e.currentTarget && onKapat()}
    >
      <OverlayLayer onClose={onKapat} lockScroll={false} />
      <div
        ref={kutu}
        role="dialog"
        aria-modal="true"
        aria-label={baslik}
        onKeyDown={tus}
        className={cx(
          'bg-surface border border-line shadow-pop',
          genis ? 'absolute w-64 rounded-xl p-1 origin-top' : 'w-full rounded-t-2xl border-b-0 p-3'
        )}
        style={genis ? konum : { paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
      >
        {!genis && <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-line-strong" aria-hidden="true" />}
        <div className={cx('ui-eyebrow', genis ? 'px-2.5 pt-1.5 pb-1' : 'px-3 pb-1.5')}>{baslik}</div>
        <ul className={cx('grid gap-0.5 overflow-y-auto overscroll-contain', genis ? 'max-h-[70vh]' : 'max-h-[65dvh]')}>
          {grup.liste.map((a, n) => {
            const secili = grup.secili === a.id;
            // Aşama 457: menü grubunda bölüm başlığı (tıklanmaz) ve alt sayfası olmayan bölüm satırı
            if (a.baslik)
              return (
                <li key={a.id} aria-hidden="true" className={cx('text-3xs font-bold uppercase tracking-wider text-subtle', genis ? 'px-2.5 pt-2 pb-0.5' : 'px-3 pt-2.5 pb-1')}>
                  {a.title}
                </li>
              );
            return (
              <li key={a.id} className={cx(a.tek && n > 0 && 'mt-1 pt-1 border-t border-line')}>
                <button
                  type="button"
                  data-alt={a.id}
                  aria-current={secili ? 'page' : undefined}
                  onClick={() => sec(a.id)}
                  className={cx(
                    'w-full text-left flex items-center gap-2 rounded-lg text-sm transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-brand focus-visible:-outline-offset-2',
                    genis ? 'h-8 px-2.5' : 'min-h-11 px-3',
                    // Aşama 732: bekleyeni olan alt sayfa kırmızı + "(N)"
                    altYeniVar(a)
                      ? cx('text-danger-fg font-semibold', secili ? 'bg-brand-soft' : 'hover:bg-surface-2 active:bg-surface-2')
                      : secili
                        ? 'bg-brand-soft text-brand-fg font-semibold'
                        : 'text-fg hover:bg-surface-2 active:bg-surface-2',
                    a.tek && 'font-semibold'
                  )}
                >
                  <AltSayfaAdi a={a} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body
  );
};

// Aşama 572: telefon "Diğer" levhası öğretmen ve öğrencide ortak (alt sayfası olan bölüm levhanın içinde açılır)
const DigerLevhasi: React.FC<{ id: string; more: AkMenuOge[]; altGrup: (id: string) => AkAltGrup | null; onKapat: () => void; children?: React.ReactNode }> = ({
  id,
  more,
  altGrup,
  onKapat,
  children,
}) => {
  const [digerGrup, setDigerGrup] = useState<string | null>(null); // Aşama 448: Diğer levhasında açık bölüm / grup
  return createPortal(
      <div
        className="md:hidden fixed inset-0 z-(--z-cekmece) bg-slate-950/50 backdrop-blur-[2px] flex items-end"
        onMouseDown={(e) => e.target === e.currentTarget && onKapat()}
      >
        <OverlayLayer onClose={() => onKapat()} lockScroll={false} />
        <div
          id={id}
          role="dialog"
          aria-modal="true"
          aria-label="Diğer bölümler"
          className="w-full bg-surface border-t border-line rounded-t-2xl shadow-pop p-3"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
        >
          <div className="flex items-center justify-between px-2 pt-1 pb-2">
            <span className="text-sm font-semibold text-fg">Diğer bölümler</span>
            <button type="button" onClick={() => onKapat()} className="ui-btn ui-btn-ghost ui-btn-icon" aria-label="Kapat">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1 max-h-[70dvh] overflow-y-auto overscroll-contain">
            {more.map((item) => {
              // Aşama 448: alt sayfası olan bölüm bu levhanın içinde açılır
              const g = altGrup(item.id);
              const acik = !!g && digerGrup === item.id;
              return (
              <React.Fragment key={item.id}>
              <button
                type="button"
                onClick={() => {
                  if (g) setDigerGrup(acik ? null : item.id);
                  else {
                    onKapat();
                    item.onClick();
                  }
                }}
                aria-expanded={g ? acik : undefined}
                className={cx(
                  'flex items-center gap-3 px-3 py-2 rounded-2xl text-left cursor-pointer',
                  item.current ? 'bg-brand-soft' : 'hover:bg-surface-2'
                )}
              >
                <IconBox icon={item.icon as React.ComponentType<{ className?: string }>} tone={item.tone || 'brand'} size="sm" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-fg">{item.title}</span>
                  {item.aciklama && <span className="block text-xs text-muted truncate">{item.aciklama}</span>}
                </span>
                {!!item.badge && item.badge > 0 && <span className="ui-chip ui-chip-danger">{item.badge} yeni</span>}
                {g && <ChevronDown className={cx('w-4 h-4 text-muted shrink-0 transition-transform duration-300', acik && 'rotate-180')} />}
              </button>
              {acik && g && (
                <ul className="ml-14 mr-1 mb-1 p-1 rounded-xl bg-surface-2 grid gap-0.5">
                  {g.liste.map((a, n) =>
                    a.baslik ? (
                      <li key={a.id} aria-hidden="true" className="px-3 pt-2 pb-0.5 text-3xs font-bold uppercase tracking-wider text-subtle">
                        {a.title}
                      </li>
                    ) : (
                    <li key={a.id} className={cx(a.tek && n > 0 && 'mt-1 pt-1 border-t border-line')}>
                      <button
                        type="button"
                        aria-current={g.secili === a.id ? 'page' : undefined}
                        onClick={() => {
                          onKapat();
                          setDigerGrup(null);
                          if (g.secili !== a.id) g.sec(a.id);
                        }}
                        className={cx(
                          'w-full text-left flex items-center min-h-10 px-3 rounded-lg text-sm cursor-pointer transition-colors',
                          // Aşama 732: bekleyeni olan alt sayfa kırmızı + "(N)"
                          altYeniVar(a)
                            ? cx('text-danger-fg font-semibold', g.secili === a.id ? 'bg-surface' : 'hover:bg-surface')
                            : g.secili === a.id
                              ? 'bg-surface text-brand-fg font-semibold'
                              : 'text-fg hover:bg-surface',
                          a.tek && 'font-semibold'
                        )}
                      >
                        <AltSayfaAdi a={a} />
                      </button>
                    </li>
                    )
                  )}
                </ul>
              )}
              </React.Fragment>
              );
            })}
            {children}
          </div>
        </div>
      </div>,
    document.body
  );
};

// Telefon için alt menü (yalnızca dar ekranlarda görünür)
export const TeacherBottomNav: React.FC<{
  activeTab: TeacherTabType;
  isAdmin: boolean;
  unreadMessages: number;
  onSelect: (tab: TeacherTabType) => void;
  onLogout: () => void;
}> = ({ activeTab, isAdmin, unreadMessages, onSelect, onLogout }) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const [altAcik, setAltAcik] = useState<{ tab: string; el: HTMLElement } | null>(null); // Aşama 448
  // Aşama 457: telefon alt menüsü de sol menüyle aynı öğeleri (gruplar dahil) kullanır; ilk dördü altta, kalanı "Diğer"de
  const ogeler: AkMenuOge[] = ogretmenMenuOgeleri(dataService.getCurrentTeacher(), activeTab, (t) => pick(t), unreadMessages).filter(
    (o) => o.id !== 'user_management' || isAdmin
  );
  const altGrup = (id: string) => ogeler.find((o) => o.id === id)?.alt?.() ?? null;
  // Aşama 570: tercih edilen dördünden biri kapalıysa (ör. Ölçme rolünde Ödev/Etüt yok) boş hücre kalmasın;
  // yer menü sırasındaki sonraki öğeyle dolar (Yönetim hariç), alt menü öğe sayısı kadar sütun olur
  const tercih = BOTTOM_NAV_PRIMARY.map((id) => ogeler.find((o) => o.id === id)).filter((o): o is AkMenuOge => !!o);
  const primary = [...tercih, ...ogeler.filter((o) => !tercih.includes(o) && o.id !== 'user_management')].slice(0, BOTTOM_NAV_PRIMARY.length);
  const more = ogeler.filter((o) => !primary.includes(o));
  const moreActive = more.some((o) => o.current);
  // Aşama 572: Diğer rozeti yalnız Diğer'deki bölümlerin yenileri (Mesajlar altta görünüyorsa iki kez sayılmaz)
  const moreBadge = more.reduce((t, o) => t + (o.badge || 0), 0);

  // Aşama 191: Esc ile kapanma ortak katmandan (OverlayLayer)

  const pick = (tab: TeacherTabType) => {
    setMoreOpen(false);
    onSelect(tab);
    window.scrollTo({ top: 0 });
  };

  return (
    <>
      <nav
        id="mobile-bottom-nav"
        aria-label="Alt menü"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-line"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid h-16" style={{ gridTemplateColumns: `repeat(${primary.length + 1}, minmax(0, 1fr))` }}>
          {primary.map((item) => {
            const Icon = item.icon as React.ComponentType<{ className?: string }>;
            const active = !!item.current;
            return (
              <button
                key={item.id}
                type="button"
                id={`bottom-nav-${item.id}`}
                onClick={(e) => (altGrup(item.id) ? setAltAcik({ tab: item.id, el: e.currentTarget }) : item.onClick())}
                aria-current={active ? 'page' : undefined}
                aria-haspopup={altGrup(item.id) ? 'dialog' : undefined}
                title={item.kisa && item.kisa !== item.title ? item.title : undefined}
                className={cx(
                  'flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors',
                  active ? 'text-brand-fg' : 'text-muted hover:text-fg'
                )}
              >
                <span className={cx('flex items-center justify-center w-12 h-7 rounded-full transition-colors', active && 'bg-brand-soft')}>
                  <Icon className="w-5 h-5" />
                </span>
                {/* Aşama 572: sol menüdeki kısa adla aynı (tam ad title'da) */}
                {item.kisa || item.title}
              </button>
            );
          })}
          <button
            type="button"
            id="bottom-nav-more"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className={cx(
              'relative flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors',
              moreActive ? 'text-brand-fg' : 'text-muted hover:text-fg'
            )}
          >
            <span className={cx('relative flex items-center justify-center w-12 h-7 rounded-full', moreActive && 'bg-brand-soft')}>
              <MoreHorizontal className="w-5 h-5" />
              {moreBadge > 0 && (
                <span className="absolute -top-1 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-2xs font-bold flex items-center justify-center">
                  {moreBadge > 99 ? '99+' : moreBadge}
                </span>
              )}
            </span>
            Diğer
          </button>
        </div>
      </nav>

      {moreOpen && (
        <DigerLevhasi id="bottom-nav-more-sheet" more={more} altGrup={altGrup} onKapat={() => setMoreOpen(false)}>
          <div className="ui-divider my-1" />
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              openCommandPalette();
            }}
            className="flex items-center gap-3 px-3 py-2 rounded-2xl text-left hover:bg-surface-2 cursor-pointer"
          >
            <IconBox icon={Search} tone="neutral" size="sm" />
            <span className="text-sm font-semibold text-fg">Hızlı Ara</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              onLogout();
            }}
            className="flex items-center gap-3 px-3 py-2 rounded-2xl text-left hover:bg-danger-soft cursor-pointer"
          >
            <IconBox icon={LogOut} tone="danger" size="sm" />
            <span className="text-sm font-semibold text-danger-fg">Çıkış Yap</span>
          </button>
        </DigerLevhasi>
      )}
      {altAcik && (() => {
        const g = altGrup(altAcik.tab);
        const ad = ogeler.find((i) => i.id === altAcik.tab)?.title || '';
        return g ? <AltSayfaMenusu baslik={ad} grup={g} anchor={altAcik.el} onKapat={() => setAltAcik(null)} /> : null;
      })()}
    </>
  );
};

// Öğrenci portalı için telefon alt menüsü
// Aşama 572: sol menüyle aynı öğeler (StudentPortal solMenu): beşten fazlaysa ilk dördü altta, kalanı "Diğer" levhasında.
// Eskiden sabit beş öğe vardı; Deneme, Mesaj, Oyun ve Bildirimler telefonda alt menüden açılamıyordu.
const OGR_ALT_SAYI = 5;
export const StudentBottomNav: React.FC<{ ogeler: AkMenuOge[] }> = ({ ogeler }) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const [altAcik, setAltAcik] = useState<{ id: string; ad: string; el: HTMLElement } | null>(null);
  const altGrup = (id: string) => ogeler.find((o) => o.id === id)?.alt?.() ?? null;
  const primary = ogeler.length > OGR_ALT_SAYI ? ogeler.slice(0, OGR_ALT_SAYI - 1) : ogeler;
  const more = ogeler.filter((o) => !primary.includes(o));
  const moreActive = more.some((o) => o.current);
  const moreBadge = more.reduce((t, o) => t + (o.badge || 0), 0);
  const acikGrup = altAcik ? altGrup(altAcik.id) : null;
  return (
  <>
  <nav
    id="student-mobile-bottom-nav"
    aria-label="Alt menü"
    className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-line"
    style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
  >
    <div className="grid h-16" style={{ gridTemplateColumns: `repeat(${primary.length + (more.length ? 1 : 0)}, minmax(0, 1fr))` }}>
      {primary.map((item) => {
        const Icon = item.icon as React.ComponentType<{ className?: string }>;
        const active = !!item.current;
        const badge = item.badge || 0;
        const g = altGrup(item.id);
        return (
          <button
            key={item.id}
            type="button"
            id={`student-bottom-nav-${item.id}`}
            onClick={(e) => (g ? setAltAcik({ id: item.id, ad: item.title, el: e.currentTarget }) : item.onClick())}
            aria-current={active && !g ? 'page' : undefined}
            aria-haspopup={g ? 'dialog' : undefined}
            title={item.kisa && item.kisa !== item.title ? item.title : undefined}
            className={cx(
              'flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors',
              active ? 'text-brand-fg' : 'text-muted hover:text-fg'
            )}
          >
            <span className={cx('relative flex items-center justify-center w-12 h-7 rounded-full transition-colors', active && 'bg-brand-soft')}>
              <Icon className="w-5 h-5" />
              {badge > 0 && (
                <span className="absolute -top-1 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-2xs font-bold flex items-center justify-center">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </span>
            {item.kisa || item.title}
          </button>
        );
      })}
      {more.length > 0 && (
        <button
          type="button"
          id="student-bottom-nav-more"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          className={cx(
            'flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors',
            moreActive ? 'text-brand-fg' : 'text-muted hover:text-fg'
          )}
        >
          <span className={cx('relative flex items-center justify-center w-12 h-7 rounded-full transition-colors', moreActive && 'bg-brand-soft')}>
            <MoreHorizontal className="w-5 h-5" />
            {moreBadge > 0 && (
              <span className="absolute -top-1 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-2xs font-bold flex items-center justify-center">
                {moreBadge > 99 ? '99+' : moreBadge}
              </span>
            )}
          </span>
          Diğer
        </button>
      )}
    </div>
  </nav>
  {moreOpen && <DigerLevhasi id="student-bottom-nav-more-sheet" more={more} altGrup={altGrup} onKapat={() => setMoreOpen(false)} />}
  {altAcik && acikGrup && <AltSayfaMenusu baslik={altAcik.ad} grup={acikGrup} anchor={altAcik.el} onKapat={() => setAltAcik(null)} />}
  </>
  );
};
