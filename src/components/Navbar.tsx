import React, { useState, useRef, useEffect, Suspense } from 'react';
import { LogOut, HeartHandshake, ClipboardCheck, CalendarClock, ShieldCheck, ChevronDown, UserCog, KeyRound, Crown, Repeat, Mail, Camera, Search, Settings2,
  MailCheck, GraduationCap, Building2, Check, ListChecks, Link2, Keyboard, FileBarChart,
} from 'lucide-react';
import { ogretmenKarnesiAc } from '../lib/ogretmenKarnesiAc'; // Aşama 436
import { UserRole, Student, Teacher, AuthSession, TeacherTabType } from '../types';
import { lazyNamed } from '../lib/lazyLoad';
import { SyncStatusIndicator } from './Common/SyncStatusIndicator';
import { dataService, PORTAL_ADI, type PortalKod } from '../services/dataService';
import { PortalDegistirPencere } from './Auth/PortalSecimi'; // Aşama 254c
import { HesapSecPencere, BagliHesaplarPencere } from './Auth/HesapSecimi'; // Aşama 256
import { bagliHesaplar, bagliKullanilir, gozuBagYonetimi, readBagli, readGecis, readGozu, sahipKarti } from '../lib/kurumGecis'; // Aşama 256 / 263 / 267 / 702
import { KullaniciGozuSeridi } from './Layout/KullaniciGozuSeridi'; // Aşama 702
import { ogretmenMenuOgeleri } from './Layout/SolMenu'; // Aşama 448 · 457: tablet üst sırası sol menüyle aynı gruplar
import { AltSayfaMenusu } from './Layout/BottomNav'; // Aşama 448
import { GIDEN_ULASMADI_OLAYI } from '../lib/bildirimHedef'; // Aşama 636
import { openCommandPalette } from './Layout/aramaPaleti'; // Aşama 597
import { kisayollariAc } from './Layout/Kisayollar'; // Aşama 316
import { ThemeToggle, cx } from './ui/kit';
import { anaSayfaTuru, type AnaSayfaTuru } from './Home/anaSayfaSecimi'; // Aşama 607: başlık altındaki panel adı
// Aşama 607: başlık altı panel adı (kişinin açılan ana sayfasına göre; tek kaynak anaSayfaTuru)
const PANEL_ADI: Record<Exclude<AnaSayfaTuru, null>, string> = {
  sistem: 'Sistem yönetimi',
  kurum: 'Kurum yönetimi',
  mudur: 'Müdür paneli',
  mudur_yrd: 'Müdür yardımcısı paneli',
  rehberlik: 'Rehberlik paneli',
  olcme: 'Ölçme ve değerlendirme',
  etut: 'Etüt paneli',
  ogretmen: 'Öğretmen Paneli',
};
import { KurumSecici, KurumGecisSeridi } from './Layout/KurumSecici';
import { profilResmi, ogretmenProfilRol, type ProfilKisi, type ProfilRol } from '../lib/profilResmi';

// Aşama 103: profil / şifre / avatar / e-posta pencereleri ana dosyada taşınmaz; açılınca indirilir
const TeacherProfileEditModal = lazyNamed(() => import('./Teacher/TeacherProfileModals'), 'TeacherProfileEditModal');
const TeacherPasswordModal = lazyNamed(() => import('./Teacher/TeacherProfileModals'), 'TeacherPasswordModal');
const IkiAdimPenceresi = lazyNamed(() => import('./Teacher/IkiAdimPenceresi'), 'IkiAdimPenceresi'); // Aşama 440
const TeacherApprovalModal = lazyNamed(() => import('./Teacher/TeacherApprovalModal'), 'TeacherApprovalModal');
const SentCommunicationsModal = lazyNamed(() => import('./Teacher/SentCommunicationsModal'), 'SentCommunicationsModal');
type GidenFiltre = import('./Teacher/SentCommunicationsModal').GidenFiltre; // Aşama 511
const MailSettingsModal = lazyNamed(() => import('./Teacher/MailSettingsModal'), 'MailSettingsModal');
const TeacherAvatarModal = lazyNamed(() => import('./Teacher/TeacherAvatarModal'), 'TeacherAvatarModal');
const StudentAvatarModal = lazyNamed(() => import('./Student/StudentAvatarModal'), 'StudentAvatarModal');
const StudentProfileEditModal = lazyNamed(() => import('./Student/StudentProfileModals'), 'StudentProfileEditModal');
const StudentPasswordModal = lazyNamed(() => import('./Student/StudentProfileModals'), 'StudentPasswordModal');
const KurtarmaPinPenceresi = lazyNamed(() => import('./Student/KurtarmaPinPenceresi'), 'KurtarmaPinPenceresi'); // Aşama 765

export interface NavbarProps {
  role?: UserRole;
  currentRole?: UserRole;
  authSession?: AuthSession | null;
  onRoleChange?: (role: UserRole) => void;
  onRoleSwitch?: (role: UserRole) => void;
  onOpenTeacherLogin?: () => void;
  onOpenStudentLogin?: () => void;
  onOpenStudentRegister?: () => void;
  currentStudent?: Student | null;
  onStudentLogout?: () => void;
  onLogout?: () => void;
  unreadCount?: number;
  urgentHomeworkCount?: number;
  onOpenAuthModal?: () => void;
  teacherNotificationBell?: React.ReactNode;
  activeTeacherTab?: TeacherTabType;
  onSelectTeacherTab?: (tab: TeacherTabType) => void;
  unreadMessagesCount?: number;
  documentsCount?: number;
}

// Yuvarlak profil resmi (Aşama 171: fotoğraf / seçilen çizim; yoksa cinsiyet ve role göre otomatik çizim)
const Avatar: React.FC<{ person?: ProfilKisi | null; rol: ProfilRol; size?: 'sm' | 'md' }> = ({ person, rol, size = 'sm' }) => (
  <span className={cx('rounded-full overflow-hidden flex shrink-0 ring-2 ring-surface bg-surface-2', size === 'md' ? 'w-10 h-10' : 'w-8 h-8')}>
    <img src={profilResmi(person, rol)} alt={person?.name || ''} decoding="async" className="w-full h-full object-cover" />
  </span>
);

// Aşama 243: portal simgeleri (hesap menüsündeki "Portal" bölümü)
const PORTAL_IKON: Record<PortalKod, React.ComponentType<{ className?: string }>> = {
  idare: Building2,
  rehberlik: HeartHandshake,
  olcme: ClipboardCheck,
  ogretmen: GraduationCap,
  etut: CalendarClock,
  yonetici: Settings2,
};

const MenuItem: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  onClick: () => void;
  tone?: 'default' | 'danger' | 'warning';
  trailing?: React.ReactNode;
}> = ({ icon: Icon, children, onClick, tone = 'default', trailing }) => (
  <button
    type="button"
    onClick={onClick}
    className={cx(
      'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-sm cursor-pointer transition-colors',
      tone === 'danger'
        ? 'text-danger-fg hover:bg-danger-soft'
        : tone === 'warning'
        ? 'text-warning-fg hover:bg-warning-soft'
        : 'text-fg-2 hover:bg-surface-2 hover:text-fg'
    )}
  >
    <Icon className="w-4 h-4 shrink-0 opacity-80" />
    <span className="flex-1 min-w-0 truncate">{children}</span>
    {trailing}
  </button>
);

export const Navbar: React.FC<NavbarProps> = ({
  authSession,
  currentStudent,
  onStudentLogout,
  onLogout,
  activeTeacherTab = 'home',
  onSelectTeacherTab,
  unreadMessagesCount = 0,
}) => {
  const isTeacherSession = authSession?.role === 'teacher';
  const isStudentSession = authSession?.role === 'student';

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [altAcik, setAltAcik] = useState<{ tab: string; el: HTMLElement } | null>(null); // Aşama 448: tablet açılır listesi
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [ikiAdimAcik, setIkiAdimAcik] = useState(false); // Aşama 440
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [isSentCommunicationsOpen, setIsSentCommunicationsOpen] = useState(false);
  const [gidenFiltre, setGidenFiltre] = useState<GidenFiltre>('all'); // Aşama 511
  const [isMailSettingsOpen, setIsMailSettingsOpen] = useState(false);
  const [isStudentEditProfileOpen, setIsStudentEditProfileOpen] = useState(false);
  const [isStudentChangePasswordOpen, setIsStudentChangePasswordOpen] = useState(false);
  const [kurtarmaPinAcik, setKurtarmaPinAcik] = useState(false); // Aşama 765
  const [isStudentAvatarModalOpen, setIsStudentAvatarModalOpen] = useState(false);

  const menuRef = useRef<HTMLDivElement | null>(null);

  const currentTeacher = isTeacherSession ? (authSession!.user as Teacher) : null;
  // Aşama 243: kurum yöneticisi işareti seçili portala göre (İdare / Öğretmen portalında yönetici bölümleri gizli)
  const yoneticiGorunum = isTeacherSession && dataService.yoneticiKaydi(currentTeacher);
  const portallar = isTeacherSession ? dataService.getPortallar() : [];
  const aktifPortal = dataService.getPortal();
  // Aşama 254c: birden çok portalı olan kişide kurum logosu portal değişim penceresini açar
  const [portalPencere, setPortalPencere] = useState(false);
  // Aşama 256: sistem sahibinin bağlı (kendi) hesapları: logoya basınca hesap seçimi; bağlı hesaptayken geri dönüş
  const bagliIcinde = isTeacherSession && !!readBagli();
  const sahipPaneli = isTeacherSession && bagliKullanilir() && !readGecis(); // Aşama 263: her öğretmenin ana hesabı
  // Aşama 267: sistem sahibi bir öğretmenin gözüyle bakarken onun bağlarını yönetir (yalnız bağla / kaldır)
  const bagYonetimi = sahipPaneli || (isTeacherSession && gozuBagYonetimi());
  const [bagliVar, setBagliVar] = useState(false);
  const [hesapPencere, setHesapPencere] = useState(false);
  const [bagliYonet, setBagliYonet] = useState(false);
  useEffect(() => {
    if (!sahipPaneli) return;
    let iptal = false;
    bagliHesaplar()
      .then((l) => !iptal && setBagliVar(l.length > 0))
      .catch(() => undefined);
    return () => {
      iptal = true;
    };
  }, [sahipPaneli, bagliYonet]);
  // Aşama 266: sistem sahibi kuruma geçtiyse ya da gözüyle bakıyorsa logo "kendi panelime dön" seçimini açar
  const gecisIcinde = isTeacherSession && !!readGecis() && !bagliIcinde;
  const hesapSecimi = bagliIcinde || gecisIcinde || (sahipPaneli && bagliVar);
  // Aşama 171: profil resminin rolü (unvan isteği yok: branş + yönetici bilgisi yeter)
  const avatarRol: ProfilRol = currentTeacher ? ogretmenProfilRol(currentTeacher) : 'student';
  const activeStudent = isStudentSession ? (authSession!.user as Student) : currentStudent;

  // Yönetici kontrolü tek yerden yapılır (isim değil, kayıttaki yönetici yetkisi esas alınır)
  const isTeacherAdmin = isTeacherSession && dataService.isTeacherAdmin(currentTeacher);
  // Aşama 18: kurumuna kapalı bölümler ve yetkisi olmadığı yönetim sekmesi menüde görünmez
  // Aşama 260: geniş ekranda (901 px ve üstü) bölümler her sayfada soldaki simge menüde; bu satır yalnız tablette görünür

  // Aşama 511: "E-posta alıcıya ulaşmadı" telefon bildirimi /?giden=ulasmadi açar → Giden e-postalar, Ulaşmayan süzgeciyle
  useEffect(() => {
    if (!isTeacherSession) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get('giden') !== 'ulasmadi') return;
    q.delete('giden');
    const kalan = q.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${kalan ? `?${kalan}` : ''}${window.location.hash}`);
    setGidenFiltre('failed');
    setIsSentCommunicationsOpen(true);
  }, [isTeacherSession]);
  // Aşama 636: uygulama açıkken gelen "ulaşmadı" bildirimi (sayfa yeniden yüklenmez; lib/bildirimHedef.ts)
  useEffect(() => {
    if (!isTeacherSession) return;
    const ac = () => {
      setGidenFiltre('failed');
      setIsSentCommunicationsOpen(true);
    };
    window.addEventListener(GIDEN_ULASMADI_OLAYI, ac);
    return () => window.removeEventListener(GIDEN_ULASMADI_OLAYI, ac);
  }, [isTeacherSession]);

  // Menü dışına tıklanınca veya Esc'e basılınca kapat
  useEffect(() => {
    if (!isMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setIsMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isMenuOpen]);

  const handleLogoutAction = () => {
    if (onLogout) onLogout();
    else if (onStudentLogout) onStudentLogout();
  };

  const goTab = (tab: TeacherTabType) => {
    setIsMenuOpen(false);
    onSelectTeacherTab && onSelectTeacherTab(tab);
  };
  // Aşama 448: tablet üst sırasında alt sayfası olan bölüm, hemen altında açılır liste açar (sayfada sekme düğmesi yok)
  // Aşama 457: üst sıra sol menüyle aynı öğeler (gruplar dahil); alt sayfası / bölümü olan öğe açılır liste açar
  const menuOgeleri = isTeacherSession && onSelectTeacherTab ? ogretmenMenuOgeleri(currentTeacher, activeTeacherTab ?? 'home', (t) => goTab(t), unreadMessagesCount) : [];
  const altGrubu = (id: string) => menuOgeleri.find((o) => o.id === id)?.alt?.() ?? null;

  const closeAnd = (fn: () => void) => () => {
    setIsMenuOpen(false);
    fn();
  };

  // Aşama 82-83: öğretmende ve öğrencide kendi kurumunun adı ve logosu görünür
  // Aşama 228: kurum adı yoksa eski "BAŞARI & EĞİTİM" yerine marka adı bilirEdu
  const kurumBrand = dataService.getBrand();
  const brandName = kurumBrand.name || 'bilirEdu';
  // Aşama 460: logo yüklenemezse (silinmiş / ağ hatası) boş beyaz plaka yerine biliredu logosu görünür
  const [bozukLogo, setBozukLogo] = useState('');
  const brandLogo = kurumBrand.logo && kurumBrand.logo !== bozukLogo ? kurumBrand.logo : '';

  const brand = (
    <button
      type="button"
      onClick={() => (hesapSecimi ? setHesapPencere(true) : portallar.length > 1 ? setPortalPencere(true) : goTab('home'))}
      title={hesapSecimi ? (portallar.length > 1 ? 'Hesap ve portal değiştir' : 'Hesap değiştir') : portallar.length > 1 ? 'Portal değiştir' : 'Ana Sayfa'}
      className="flex items-center gap-2.5 shrink-0 cursor-pointer rounded-xl -ml-1 pl-1 pr-2 py-1 hover:bg-surface-2 transition-colors min-w-0"
    >
      {brandLogo ? (
        // Aşama 92: kurum logosu büyük ve oranı korunarak (geniş logolar da sığar)
        <span className="h-10 sm:h-12 min-w-10 sm:min-w-12 max-w-[7.5rem] sm:max-w-[10rem] rounded-xl bg-white border border-line px-1.5 py-1 flex items-center justify-center shadow-sm overflow-hidden">
          <img src={brandLogo} alt="" className="h-full w-auto max-w-full object-contain" onError={() => setBozukLogo(brandLogo)} />
        </span>
      ) : (
        <img src="/logo.svg?v=167" alt="" className="w-9 h-9 rounded-xl shadow-sm shrink-0" />
      )}
      <span className="hidden sm:block text-left leading-tight min-w-0">
        <span className="block text-sm font-bold text-fg tracking-tight truncate max-w-[14rem]">{brandName}</span>
        {/* Aşama 607: alt yazı kişinin çalıştığı panel (eskiden sistem sahibi, müdür, rehberlik… hepsinde "Öğretmen Paneli") */}
        <span className="block text-xs text-muted">{isStudentSession ? 'Öğrenci Portalı' : PANEL_ADI[anaSayfaTuru() || 'ogretmen']}</span>
      </span>
    </button>
  );

  return (
    <>
      {hesapSecimi && <HesapSecPencere open={hesapPencere} onClose={() => setHesapPencere(false)} onPortal={() => goTab('home')} />}
      {bagYonetimi && <BagliHesaplarPencere open={bagliYonet} onClose={() => setBagliYonet(false)} />}
      {portallar.length > 1 && (
        <PortalDegistirPencere open={portalPencere} onClose={() => setPortalPencere(false)} onSec={() => goTab('home')} />
      )}
      {/* Aşama 702: gözüyle bakarken şerit üst menünün içinde en üstte; güvenli alan payını şerit alır (çift boşluk olmaz) */}
      <header className={cx('sticky top-0 z-40 w-full bg-surface/90 backdrop-blur-md border-b border-line', !readGozu() && 'pt-safe')}>
        <KullaniciGozuSeridi />
        <div className="app-container">
          <div className="flex items-center gap-2 sm:gap-3 h-14 sm:h-16">
            {brand}

            {isStudentSession && activeStudent && (
              /* Aşama 618: telefonda "Merhaba, Can" ana sayfadaki "İyi günler Can" ile iki kez selamdı; üst çubukta kim + sınıf */
              <span className="sm:hidden text-sm font-semibold text-fg truncate min-w-0">
                {activeStudent.name.split(' ')[0]}
                {activeStudent.className ? <span className="font-normal text-muted"> · {activeStudent.className}</span> : null}
              </span>
            )}

            {/* Hızlı arama (öğretmen) */}
            {isTeacherSession && (
              <>
                {/* Aşama 602: yazı rengi muted (subtle, yüzey-2 zeminde 4,2:1 idi) */}
                <button data-serbest="arama kutusu"
                  type="button"
                  id="navbar-search-btn"
                  onClick={openCommandPalette}
                  className="hidden md:flex min-w-0 shrink items-center gap-2 ml-2 lg:ml-6 w-52 lg:w-64 xl:w-80 h-8 px-3 rounded-lg border border-line bg-surface-2 text-xs text-muted hover:border-line-strong hover:text-muted transition-colors cursor-pointer"
                  title="Hızlı ara (Ctrl+K)"
                >
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span className="flex-1 text-left truncate">Öğrenci, ödev, sayfa ara…</span>
                  <kbd className="text-xs font-semibold px-1.5 py-0.5 rounded-lg border border-line bg-surface text-muted font-sans">Ctrl K</kbd>{/* Aşama 618: 9,8 px okunmuyordu */}
                </button>
              </>
            )}

            <div className="flex-1" />

            {isTeacherSession && (
              <button
                type="button"
                onClick={openCommandPalette}
                className="md:hidden ui-btn ui-btn-ghost ui-btn-icon"
                aria-label="Hızlı ara"
                title="Hızlı ara"
              >
                <Search className="w-5 h-5" />
              </button>
            )}

            {/* Aşama 97: kurumlar arası geçiş (yalnızca genel yönetici) */}
            {isTeacherSession && <KurumSecici />}
            <SyncStatusIndicator variant="badge" className="hidden sm:inline-flex shrink-0" />
            <ThemeToggle />

            {/* Profil menüsü */}
            {(isTeacherSession && currentTeacher) || (isStudentSession && activeStudent) ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  id={isTeacherSession ? 'navbar-teacher-profile-dropdown-btn' : 'navbar-student-menu-dropdown-btn'}
                  onClick={() => setIsMenuOpen((o) => !o)}
                  aria-expanded={isMenuOpen}
                  aria-haspopup="true"
                  className={cx(
                    'flex items-center gap-2 rounded-full sm:rounded-xl pl-0.5 sm:pl-1 pr-1 sm:pr-2 py-0.5 sm:py-1 cursor-pointer transition-colors',
                    isMenuOpen ? 'bg-surface-2' : 'hover:bg-surface-2'
                  )}
                  title="Hesap menüsü"
                >
                  <span className="relative">
                    <Avatar person={isTeacherSession ? currentTeacher : activeStudent} rol={avatarRol} />
                    {isTeacherSession && yoneticiGorunum && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-warning text-white flex items-center justify-center ring-2 ring-surface" title="Yönetici">
                        <Crown className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </span>
                  <span className="hidden lg:block text-left leading-tight max-w-[160px]">
                    <span className="block text-sm font-semibold text-fg truncate">
                      {isTeacherSession ? currentTeacher?.name : activeStudent?.name}
                    </span>
                    <span className="block text-xs text-muted truncate">
                      {isTeacherSession ? currentTeacher?.branch || 'Öğretmen' : activeStudent?.className || 'Öğrenci'}
                    </span>
                  </span>
                  <ChevronDown className={cx('hidden sm:block w-4 h-4 text-muted transition-transform', isMenuOpen && 'rotate-180')} />
                </button>

                {isMenuOpen && (
                  <div
                    className="absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-1.5rem))] bg-surface border border-line rounded-2xl shadow-pop p-2 z-50"
                  >
                    {/* Kim olduğu */}
                    <div className="flex items-center gap-3 px-2 py-2 mb-1">
                      <Avatar size="md" person={isTeacherSession ? currentTeacher : activeStudent} rol={avatarRol} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-fg truncate">
                          {isTeacherSession ? currentTeacher?.name : activeStudent?.name}
                        </p>
                        <p className="text-xs text-muted truncate">
                          {isTeacherSession
                            ? currentTeacher?.branch || 'Öğretmen'
                            : `${activeStudent?.className || 'Öğrenci'} · No: ${activeStudent?.studentNumber || activeStudent?.id}`}
                        </p>
                        {isTeacherSession && yoneticiGorunum && (
                          <span className="ui-chip ui-chip-warning mt-1" id="role-chip">
                            <Crown className="w-3 h-3" /> {dataService.isHeadAdmin() ? 'Genel Yönetici' : dataService.isKurumAdmin() ? 'Kurum Yöneticisi' : 'Yönetici'}
                          </span>
                        )}
                        {isTeacherSession && !yoneticiGorunum && dataService.getMyKurum().kurumName && (
                          <span className="ui-chip mt-1">{dataService.getMyKurum().kurumName}</span>
                        )}
                        {isTeacherSession && aktifPortal && (
                          <span className="ui-chip mt-1 ml-1" id="portal-chip">{PORTAL_ADI[aktifPortal]} portalı</span>
                        )}
                      </div>
                    </div>
                    <div className="ui-divider my-1" />

                    {isTeacherSession ? (
                      <>
                        <MenuItem icon={UserCog} onClick={closeAnd(() => setIsEditProfileOpen(true))}>
                          Bilgilerimi Güncelle
                        </MenuItem>
                        <MenuItem icon={Camera} onClick={closeAnd(() => setIsAvatarModalOpen(true))}>
                          Profil Resmi
                        </MenuItem>
                        <MenuItem icon={KeyRound} onClick={closeAnd(() => setIsChangePasswordOpen(true))}>
                          Şifre Değiştir
                        </MenuItem>
                        {/* Aşama 440: kendi hesabında (sistem sahibi Yönetim'den; geçiş / gözü oturumunda yok) */}
                        {!dataService.isHeadAdmin() && !readGecis() && (
                          <MenuItem icon={ShieldCheck} onClick={closeAnd(() => setIkiAdimAcik(true))}>
                            İki Adımlı Doğrulama
                          </MenuItem>
                        )}
                        <MenuItem icon={MailCheck} onClick={closeAnd(() => setIsMailSettingsOpen(true))}>
                          E-posta Ayarları
                        </MenuItem>
                        {/* Aşama 436: kendi çalışma karnesi (kurum öğretmeni) */}
                        {currentTeacher?.kurumId && (
                          <MenuItem icon={FileBarChart} onClick={closeAnd(() => ogretmenKarnesiAc(currentTeacher.id, currentTeacher.name))}>
                            Çalışma Karnem
                          </MenuItem>
                        )}
                        <MenuItem
                          icon={Mail}
                          onClick={closeAnd(() => {
                            setGidenFiltre('all');
                            setIsSentCommunicationsOpen(true);
                          })}
                        >
                          Giden E-postalar
                        </MenuItem>
                        {/* Aşama 316: klavyesi olan ekranda kısayol listesi */}
                        <div className="hidden md:block">
                          <MenuItem icon={Keyboard} onClick={closeAnd(kisayollariAc)} trailing={<kbd className="px-1.5 py-0.5 rounded border border-line bg-surface-2 text-xs font-sans text-muted">?</kbd>}>
                            Klavye kısayolları
                          </MenuItem>
                        </div>
                        {/* Aşama 256 / 263: başka kurumdaki kendi öğretmen hesabını bağlama (giriş yapılan ana hesapta) */}
                        {bagYonetimi && (
                          <MenuItem icon={Link2} onClick={closeAnd(() => setBagliYonet(true))}>
                            {sahipPaneli ? 'Bağlı hesaplarım' : 'Bağlı hesapları'}
                          </MenuItem>
                        )}
                        {bagliIcinde && (
                          <MenuItem icon={sahipKarti().head ? Crown : Repeat} onClick={closeAnd(() => setHesapPencere(true))}>
                            {sahipKarti().head ? 'Sistem sahibi hesabına dön' : 'Hesap değiştir'}
                          </MenuItem>
                        )}
                        {/* Aşama 243 / 257: çıkış yapmadan portal değiştirme (kurumda birden çok görevi olan herkes) */}
                        {portallar.length > 1 && (
                          <>
                            <div className="ui-divider my-1" />
                            <p className="px-3 pt-1.5 pb-1 ui-eyebrow">Portal</p>
                            {portallar.map((p) => (
                              <MenuItem
                                key={p}
                                icon={PORTAL_IKON[p]}
                                onClick={closeAnd(() => {
                                  if (p !== aktifPortal) {
                                    dataService.setPortal(p);
                                    goTab('home');
                                  }
                                })}
                                trailing={p === aktifPortal ? <Check className="w-4 h-4 text-brand-fg shrink-0" aria-label="Seçili" /> : undefined}
                              >
                                {PORTAL_ADI[p]}
                              </MenuItem>
                            ))}
                            {/* Aşama 254c: hatırlanan seçimi kaldırma / yeniden açma (işaretliyken her girişte sorulur) */}
                            {aktifPortal && (
                              <MenuItem
                                icon={ListChecks}
                                onClick={closeAnd(() => dataService.setPortal(aktifPortal, !dataService.portalHatirlaniyor()))}
                                trailing={!dataService.portalHatirlaniyor() ? <Check className="w-4 h-4 text-brand-fg shrink-0" aria-label="Açık" /> : undefined}
                              >
                                Girişte her seferinde sor
                              </MenuItem>
                            )}
                          </>
                        )}
                        {yoneticiGorunum && (
                          <>
                            <div className="ui-divider my-1" />
                            <p className="px-3 pt-1.5 pb-1 ui-eyebrow">Yönetici</p>
                            {dataService.isHeadAdmin() && (
                              <MenuItem
                                icon={ShieldCheck}
                                onClick={closeAnd(() => setIsApprovalModalOpen(true))}
                              >
                                Öğretmenler & Sınıf İzinleri
                              </MenuItem>
                            )}
                            {dataService.canAccessUserManagement() && (
                              <MenuItem icon={Settings2} onClick={() => goTab('user_management')}>
                                Yönetim Paneli
                              </MenuItem>
                            )}
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <MenuItem icon={UserCog} onClick={closeAnd(() => setIsStudentEditProfileOpen(true))}>
                          Bilgilerimi Güncelle
                        </MenuItem>
                        <MenuItem icon={Camera} onClick={closeAnd(() => setIsStudentAvatarModalOpen(true))}>
                          Profil Resmi
                        </MenuItem>
                        <MenuItem icon={KeyRound} onClick={closeAnd(() => setIsStudentChangePasswordOpen(true))}>
                          Şifre Değiştir
                        </MenuItem>
                        {/* Aşama 765: şifre unutulunca giriş ekranında numara + PIN ile yenileme (gözüyle bakarken yok) */}
                        {!readGozu() && (
                          <MenuItem icon={ShieldCheck} onClick={closeAnd(() => setKurtarmaPinAcik(true))}>
                            Kurtarma PIN'i
                          </MenuItem>
                        )}
                      </>
                    )}

                    <div className="ui-divider my-1" />
                    <SyncStatusIndicator variant="card" className="my-1" />
                    <MenuItem icon={LogOut} tone="danger" onClick={closeAnd(handleLogoutAction)}>
                      Güvenli Çıkış Yap
                    </MenuItem>
                  </div>
                )}
              </div>
            ) : null}

            {/* Hızlı çıkış */}
            {(isTeacherSession || isStudentSession) && (
              <button
                type="button"
                onClick={handleLogoutAction}
                id={isTeacherSession ? 'navbar-teacher-quick-logout-btn' : 'navbar-student-logout-btn'}
                className={cx('ui-btn ui-btn-ghost ui-btn-icon text-muted hover:text-danger-fg', isTeacherSession && 'hidden sm:inline-flex')}
                title="Çıkış"
                aria-label="Çıkış"
              >
                <LogOut className="w-[18px] h-[18px]" />
              </button>
            )}
          </div>

          {/* Öğretmen bölümleri (tablet ve bilgisayar) */}
          {/* Aşama 58: dar pencerede bölümler gizli kaydırma yerine alt satıra geçer (hepsine her zaman ulaşılır) */}
          {/* Aşama 607: tablette 9 bölüm tek satıra sığmıyor, "Yönetim" ikinci satıra düşüyordu; sol menüdeki gibi simge + altında
              kısa ad, eşit genişlikte tek sıra (açılır liste aynı) */}
          {isTeacherSession && onSelectTeacherTab && (
            <nav aria-label="Bölümler" className="hidden items-stretch w-full -mb-px md:max-[901px]:flex">
              {menuOgeleri.map((item) => {
                const Icon = item.icon as React.ComponentType<{ className?: string }>;
                const active = !!item.current;
                return (
                  <button
                    key={item.id}
                    type="button"
                    id={`nav-tab-${item.id}`}
                    onClick={(e) => {
                      if (altGrubu(item.id)) setAltAcik({ tab: item.id, el: e.currentTarget });
                      else {
                        setIsMenuOpen(false);
                        item.onClick();
                      }
                    }}
                    aria-current={active ? 'page' : undefined}
                    aria-haspopup={altGrubu(item.id) ? 'dialog' : undefined}
                    aria-expanded={altGrubu(item.id) ? altAcik?.tab === item.id : undefined}
                    title={item.kisa && item.kisa !== item.title ? item.title : undefined}
                    className={cx(
                      'relative flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[length:max(11px,0.6875rem)] font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer',
                      active ? 'border-brand text-fg' : 'border-transparent text-muted hover:text-fg hover:border-line-strong'
                    )}
                  >
                    <Icon className={cx('w-4 h-4', active ? 'text-brand-fg' : '')} />
                    {/* Aşama 572: tablet sırasında sol menüdeki kısa ad (tek satıra sığar; tam ad title'da) */}
                    <span className="max-w-full truncate">{item.kisa || item.title}</span>
                    {!!item.badge && item.badge > 0 && (
                      <span className="absolute top-0.5 left-1/2 ml-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-2xs font-bold flex items-center justify-center">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}
          {altAcik && (() => {
            const g = altGrubu(altAcik.tab);
            return g ? <AltSayfaMenusu baslik={menuOgeleri.find((i) => i.id === altAcik.tab)?.title || ''} grup={g} anchor={altAcik.el} onKapat={() => setAltAcik(null)} /> : null;
          })()}
        </div>
        {isTeacherSession && <KurumGecisSeridi />}
      </header>

      {/* Öğretmen pencereleri */}
      {isTeacherSession && currentTeacher && (
        <>
          <Suspense fallback={null}>
            {isAvatarModalOpen && <TeacherAvatarModal isOpen onClose={() => setIsAvatarModalOpen(false)} teacher={currentTeacher} />}
            {isEditProfileOpen && <TeacherProfileEditModal isOpen onClose={() => setIsEditProfileOpen(false)} teacher={currentTeacher} />}
            {isChangePasswordOpen && <TeacherPasswordModal isOpen onClose={() => setIsChangePasswordOpen(false)} teacher={currentTeacher} />}
            {ikiAdimAcik && <IkiAdimPenceresi onClose={() => setIkiAdimAcik(false)} />}
            {isApprovalModalOpen && <TeacherApprovalModal isOpen onClose={() => setIsApprovalModalOpen(false)} />}
            {isSentCommunicationsOpen && <SentCommunicationsModal isOpen filtre={gidenFiltre} onClose={() => setIsSentCommunicationsOpen(false)} />}
            {isMailSettingsOpen && <MailSettingsModal open onClose={() => setIsMailSettingsOpen(false)} />}
          </Suspense>
        </>
      )}

      {/* Öğrenci pencereleri */}
      {isStudentSession && activeStudent && (
        <>
          <Suspense fallback={null}>
            {isStudentAvatarModalOpen && <StudentAvatarModal isOpen onClose={() => setIsStudentAvatarModalOpen(false)} student={activeStudent} />}
            {isStudentEditProfileOpen && <StudentProfileEditModal isOpen onClose={() => setIsStudentEditProfileOpen(false)} student={activeStudent} />}
            {kurtarmaPinAcik && <KurtarmaPinPenceresi onClose={() => setKurtarmaPinAcik(false)} />}
            {isStudentChangePasswordOpen && (
              <StudentPasswordModal isOpen onClose={() => setIsStudentChangePasswordOpen(false)} student={activeStudent} />
            )}
          </Suspense>
        </>
      )}
    </>
  );
};
