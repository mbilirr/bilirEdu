import React, { Suspense, useEffect, useState } from 'react';
import type { Student, ClassGroup, TeacherTabType } from '../../types';
import { lazyNamed } from '../../lib/lazyLoad';

// ============================================================================
// Aşama 597 (hız raporu H8): hızlı arama (Ctrl+K) penceresi ana dosyadan çıktı. Burada yalnız kısayol ve
// "aramayı aç" olayı dinlenir; pencere ilk açılışta iner (sonraki açılışlar anında). Pencere inince kısayolları
// kendisi dinler; bu kabuk dinlemeyi bırakır (Ctrl+K iki kez açıp kapatmasın).
// ============================================================================

export const OPEN_SEARCH_EVENT = 'app-open-search';
export const openCommandPalette = () => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));

const CommandPalette = lazyNamed<{
  isAdmin: boolean;
  students: Student[];
  classes: ClassGroup[];
  onNavigate: (tab: TeacherTabType) => void;
  ilkAcik?: boolean;
}>(() => import('./CommandPalette'), 'CommandPalette');

export const AramaPaleti: React.FC<{
  isAdmin: boolean;
  students: Student[];
  classes: ClassGroup[];
  onNavigate: (tab: TeacherTabType) => void;
}> = (props) => {
  const [yuklendi, setYuklendi] = useState(false);
  useEffect(() => {
    if (yuklendi) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setYuklendi(true);
      }
    };
    const onOpen = () => setYuklendi(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
    };
  }, [yuklendi]);
  if (!yuklendi) return null;
  return (
    <Suspense fallback={null}>
      <CommandPalette {...props} ilkAcik />
    </Suspense>
  );
};
