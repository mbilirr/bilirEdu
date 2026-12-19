import React, { Suspense, useEffect, useRef } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { PageHeader } from '../ui/kit';
import { altSayfaAdi } from '../Layout/altSayfalar'; // Aşama 571: alt sayfa adları tek kaynak
import { useHistoryState } from '../../lib/useHistoryState';
import { lazyNamed } from '../../lib/lazyLoad';
import { useQuickFocus, setQuickFocus } from '../../lib/quickFocus';
import { AttendanceRecord, ClassGroup, GradeRecord, Student } from '../../types';
import { DersProgramim } from './DersProgramim';
import { TakvimAboneligi } from './TakvimAboneligi'; // Aşama 656
import { GecmisYillarSeridi } from '../Common/GecmisYillarSeridi'; // Aşama 639
import { dataService } from '../../services/dataService';
import { Yukleniyor } from '../ui/Durum'; // Aşama 780: ortak yükleniyor görünümü

// ============================================================================
// Aşama 220: DERSLER SAYFASI (eski "Not & Yoklama").
//  * Program: öğretmenin haftalık ders programı; derse tıklayınca ders saati yoklaması (217 veritabanı).
//  * Notlar: önceki Not & Devamsızlık ekranı aynen (GradeAttendance), yalnız ihtiyaç olunca yüklenir.
// Aşama 234: sayfa ders programında dersi olan öğretmene not izninden bağımsız açılır; "Notlar" yalnız not izni
// olana görünür (izni olmayan yalnız Program'ı görür).
// Aşama 240: idare (Kurum Özeti'ni gören) için ilk bölüm "Okul geneli"; kendi programı "Programım".
// ============================================================================

const GradeAttendance = lazyNamed(() => import('./GradeAttendance'), 'GradeAttendance');
// Aşama 240: idare için "Okul geneli" (yoklama haritası, geciken yoklamalar, izinler) — yalnız açılınca yüklenir
const DersOkulGeneli = lazyNamed(() => import('./DersOkulGeneli'), 'DersOkulGeneli');
const VekilMasasi = lazyNamed(() => import('./VekilMasasi'), 'VekilMasasi'); // Aşama 652

type Bolum = 'okul' | 'program' | 'notlar';
const STORE_KEY = 'edu_dersler_bolum_v1';

const ilkBolum = (idare: boolean): Bolum => {
  try {
    const v = window.sessionStorage.getItem(STORE_KEY);
    if (v === 'notlar' || v === 'program' || (v === 'okul' && idare)) return v;
  } catch {
    /* depolama kapalı */
  }
  return idare ? 'okul' : 'program';
};

export const DerslerSayfasi: React.FC<{
  students: Student[];
  classes: ClassGroup[];
  grades: GradeRecord[];
  attendance: AttendanceRecord[];
}> = ({ students, classes, grades, attendance }) => {
  const notlarAcik = dataService.canUseNotlar();
  const idare = dataService.showsKurumOzeti(); // Aşama 240
  // Aşama 448: seçim sol menüden de yapılır (ortak geçmiş anahtarı); son seçim oturumda hatırlanır
  const [bolumSecili, setBolumState] = useHistoryState<Bolum>('dersler.bolum', () => ilkBolum(idare));
  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORE_KEY, bolumSecili);
    } catch {
      /* depolama kapalı */
    }
  }, [bolumSecili]);
  const bolum: Bolum = (bolumSecili === 'notlar' && !notlarAcik) || (bolumSecili === 'okul' && !idare) ? 'program' : bolumSecili;
  // Aşama 448: bölüm düğmeleri kaldırıldı (alt sayfalar sol menüde); başlık bulunulan bölümün adı
  const altVar = idare || notlarAcik;
  const setBolum = (b: Bolum) => setBolumState(b);

  // Gelen seçim ilgili bölümü açar ve o bölüme yeniden iletilir (bölüm açılınca bekleyen seçimi kendisi alır).
  //  * 'teacher': Kurum Özeti'nden öğretmenin çalışmaları → Notlar
  //  * 'ders': ana sayfadaki "yoklama bekliyor" satırı → Program (o dersin yoklaması açılır)
  // Yeniden iletme olayı eşzamanlıdır; iletiyor bayrağı kendi dinleyicimizin döngüye girmesini önler.
  const iletiyor = useRef(false);
  useQuickFocus(['teacher', 'ders'], (f) => {
    if (iletiyor.current) return;
    setBolum(f.type === 'ders' || !notlarAcik ? 'program' : 'notlar');
    iletiyor.current = true;
    try {
      setQuickFocus(f.type, f.id, f.label);
    } finally {
      iletiyor.current = false;
    }
  });

  return (
    <div className="space-y-4" id="dersler-sayfasi">
      <PageHeader
        icon={ClipboardCheck}
        tone="success"
        ust={altVar ? 'Dersler' : undefined}
        title={(altVar && altSayfaAdi('grades', bolum)) || 'Dersler'}
        description={
          idare
            ? 'Okulun ders yoklaması, kendi programınız' + (notlarAcik ? ' ve notlar' : '')
            : notlarAcik
              ? 'Ders programı, ders yoklaması ve notlar'
              : 'Ders programı ve ders yoklaması'
        }
      />
      {bolum === 'okul' ? (
        <Suspense fallback={<Yukleniyor />}>
          <DersOkulGeneli students={students} classes={classes} />
          {/* Aşama 652: vekil masası (vekil yazma yetkisi: Ders programı görev alanı) */}
          {dataService.idareAlan('ders') && <VekilMasasi />}
        </Suspense>
      ) : bolum === 'program' ? (
        <>
          <DersProgramim />
          {/* Aşama 656: yalnız öğretmen — derslerini telefon takvimine abone eder */}
          <TakvimAboneligi />
        </>
      ) : (
        <>
          {/* Aşama 639: eski eğitim yılının not ve yoklamaları (varsa) */}
          <GecmisYillarSeridi tablolar={['grades', 'attendance']} id="ders-gecmis-yillar" />
          <Suspense fallback={<Yukleniyor />}>
            <GradeAttendance students={students} classes={classes} grades={grades} attendance={attendance} />
          </Suspense>
        </>
      )}
    </div>
  );
};
