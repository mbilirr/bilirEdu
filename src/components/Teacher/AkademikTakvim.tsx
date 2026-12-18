// Aşama 364: AKADEMİK TAKVİM BÖLÜNDÜ (eskiden 1.436 satır). Kutu parçaları takvim/ortak.tsx'te; yalnız yöneticinin
// açtığı pencereler (etkinlik, Excel'den yükleme, zümre üyeleri) takvim/ içinde ayrı parça ve açılınca yüklenir.
// Aşama 641 (Mustafa onaylı taslak taslaklar/akademik-takvim/akademik-takvim-v2.html, öğrencisiz): dört kutu → dört sayı kartı,
// Liste | Ay görünümü (takvim/AyIzgarasi), etkinlik ayrıntısı sağdan açılan panelde (AktEtkinlikPencere yan); satırda çip,
// yönetici işlemleri (Düzenle / Kontrol / Sil) panelde. Öğretmen sayfayı salt okur görür (kurumYetki.akademikTakvimSayfasi).
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lazyNamed, useEverTrue } from '../../lib/lazyLoad';
import {
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  Check,
  ClipboardCheck,
  Download,
  LayoutGrid,
  List,
  MapPin,
  Mic2,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { EmptyState, PageHeader, Panel, Segmented, StatCard, cx } from '../ui/kit';
import { MoreMenu } from '../ui/MoreMenu';
import { Yukleniyor } from '../ui/Durum'; // Aşama 305
import { SelectBox } from './FormParts';
import { appConfirm } from '../../lib/appDialog';
import { useQuickFocus } from '../../lib/quickFocus'; // Aşama 337
import { useMediaQuery } from '../../lib/listPaging';
import { dataService } from '../../services/dataService';
import { tatilListesi } from '../../services/dersService'; // Aşama 641: ay görünümünde okulun tatil günleri (Aşama 231)
import {
  AY_ADLARI,
  AY_KISA,
  KADEMELER,
  OKUL_AYLARI,
  SINIFLAR,
  ZUMRELER,
  araliktaMi,
  baslik,
  bugun,
  buyuk,
  durumBekleyenlerim,
  durumKey,
  egitimYili,
  etkinlikKademeleri,
  etkinlikleriSil,
  etkinlikler,
  gunAraligiYazi,
  gunEkle,
  gundeMi,
  kontrolIsaretle,
  pazartesi,
  sinifAdi,
  sinifiKapsar,
  siniflarYazi,
  sonGun,
  takvimCanliDinle,
  takvimListesi,
  tarihCoz,
  tarihYaz,
  yilAdi,
  yilAraligi,
  ayinYili,
  takvimBolumuAcik,
  type AktEtkinlik,
  durumBul,
  soruGunu,
  type AktKademe,
  type AktKapsam,
  KAPSAM_AD,
  type AktKayit,
  type AktYer,
} from '../../services/akademikTakvimService';
import { takvimSablonIndir } from '../../lib/akademikTakvimExcel';
import { useBildirimKanali } from '../../lib/bildirim'; // Aşama 353
import { BTN, DtKutu, gunleri, SecKutusu, ODAK_ADI, type Odak } from './takvim/ortak';
import { useAktDurumlar } from './takvim/useAktDurumlar'; // Aşama 375
import { DurumCip } from './takvim/DurumBolumu';
import { AyIzgarasi, NOKTA, etkinlikTonu } from './takvim/AyIzgarasi'; // Aşama 641
import { AktEtkinlikPencere } from '../Home/AktEtkinlikPencere';

// ============================================================================
// Aşama 242: AKADEMİK TAKVİM sayfası (kurum bölümü "Akademik takvim" açıksa menüde görünür)
//  * Herkes okur; kurum yöneticisi (Müdür, Müdür Yrd.) Excel yükler, etkinlik ekler / düzenler / siler, "kontrol" işaretler.
//  * Excel: kurumun kendi biçimi (her ay ayrı sayfa). Önce ekranda okunur ve gösterilir; "Kaydet"e basılınca yazılır.
//  * Ana sayfadaki "Haftanın faaliyetleri" aynı kayıtları okur; değişiklik anlık güncellemeyle her ekrana yayılır.
// ============================================================================

// Aşama 364: yönetici pencereleri (etkinlik, Excel, zümreler) ayrı parça; yalnız açılınca yüklenir
const EtkinlikPenceresi = lazyNamed<React.ComponentProps<typeof import('./takvim/EtkinlikPenceresi').EtkinlikPenceresi>>(() => import('./takvim/EtkinlikPenceresi'), 'EtkinlikPenceresi');
const ExcelPenceresi = lazyNamed<React.ComponentProps<typeof import('./takvim/ExcelPenceresi').ExcelPenceresi>>(() => import('./takvim/ExcelPenceresi'), 'ExcelPenceresi');
const TatilPenceresi = lazyNamed<React.ComponentProps<typeof import('./takvim/TatilPenceresi').TatilPenceresi>>(() => import('./takvim/TatilPenceresi'), 'TatilPenceresi'); // Aşama 726
const ZumrelerPenceresi = lazyNamed<React.ComponentProps<typeof import('./takvim/ZumrelerPenceresi').ZumrelerPenceresi>>(() => import('./takvim/ZumrelerPenceresi'), 'ZumrelerPenceresi');

type Gorunum = 'liste' | 'ay';
const GORUNUM_ANAHTARI = 'akt.gorunum'; // Aşama 641: seçilen görünüm cihazda hatırlanır

export const AkademikTakvim: React.FC = () => {
  const kurumId = dataService.getMyKurumId();
  const yonetir = dataService.canManageAkademikTakvim();
  const idare = dataService.akademikTakvimIdare(); // Aşama 641: idare "kontrol bekleyen", öğretmen "bana düşen" kartını görür
  const telefon = useMediaQuery('(max-width: 639px)');
  const [yil, setYil] = useState(() => egitimYili());
  const [kayitlar, setKayitlar] = useState<AktKayit[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const setBildirim = useBildirimKanali(); // Aşama 353: ortak bildirim
  const durumlar = useAktDurumlar(!!kurumId, yilAraligi(yil).bas); // Aşama 375 · 723: seçili yılın durumları
  const [ayrinti, setAyrinti] = useState<AktEtkinlik | null>(null); // Aşama 641: sağ panel (eski durumAc)
  const [ay, setAy] = useState(0);
  const [fSinif, setFSinif] = useState('');
  const [fZumre, setFZumre] = useState(''); // Aşama 327: zümre süzgeci
  const [fKapsam, setFKapsam] = useState<'' | AktKapsam>('');
  const [fYer, setFYer] = useState<'' | AktYer>('');
  const [suzgecAcik, setSuzgecAcik] = useState(false); // Aşama 725: telefonda süzgeçler bir düğmenin altında
  const aySeridi = useRef<HTMLDivElement>(null);
  const [kademe, setKademe] = useState<'' | AktKademe>(''); // Aşama 330
  const [odak, setOdak] = useState<Odak>(''); // Aşama 330 · 641: sayı kartı seçimi
  const [gorunum, setGorunum] = useState<Gorunum>(() => {
    try {
      return localStorage.getItem(GORUNUM_ANAHTARI) === 'ay' ? 'ay' : 'liste';
    } catch {
      return 'liste';
    }
  });
  const [seciliGun, setSeciliGun] = useState(() => tarihYaz(bugun()));
  const [tatiller, setTatiller] = useState<Map<string, string>>(() => new Map());
  const [banaDusen, setBanaDusen] = useState<Set<string>>(() => new Set()); // Aşama 641: durumunu işaretlemem beklenen (375b)
  const [duzenle, setDuzenle] = useState<AktEtkinlik | 'yeni' | null>(null);
  const [excelAcik, setExcelAcik] = useState(false);
  const [zumreAcik, setZumreAcik] = useState(false); // Aşama 328
  // Aşama 364: pencereler ayrı parça; ilk açılışta yüklenir, sonra eskisi gibi yerinde kalır
  const etkinlikVar = useEverTrue(duzenle !== null);
  const excelVar = useEverTrue(excelAcik);
  const zumreVar = useEverTrue(zumreAcik);
  const [tatilAcik, setTatilAcik] = useState(false); // Aşama 726
  const tatilVar = useEverTrue(tatilAcik);
  const [secim, setSecim] = useState<Set<string>>(() => new Set()); // Aşama 329: toplu silme
  const [siliniyor, setSiliniyor] = useState(false);
  // Aşama 337: ana sayfadan bir etkinliğe basılınca yalnız o etkinlik gösterilir ("Bütün takvim" ile çıkılır)
  const [tek, setTek] = useState<string | null>(null);
  useQuickFocus(['takvim'], (f) => {
    setTek(f.id);
    setOdak('');
    setAy(0);
    setKademe('');
    setFSinif('');
    setFZumre('');
    setFKapsam('');
    setFYer('');
    setGorunum('liste'); // Aşama 641: tek etkinlik liste görünümünde gösterilir
    if (/^\d{4}-\d{2}-\d{2}$/.test(f.label)) setYil(egitimYili(tarihCoz(f.label)));
  });
  const gorunumSec = (g: Gorunum) => {
    setGorunum(g);
    try {
      localStorage.setItem(GORUNUM_ANAHTARI, g);
    } catch {
      /* özel sekmede yazılamazsa önemsiz */
    }
  };

  // Aşama 720: yıl hızlı değiştirilince geç dönen eski yanıt yeni yılın üstüne yazmasın (yalnız son istek işlenir);
  // okuma hatasında eldeki liste yalnız AYNI yılınsa korunur, başka yılın listesi yeni yılmış gibi gösterilmez.
  const istekNo = useRef(0);
  const [bolumKapali, setBolumKapali] = useState(false);
  const listeYili = useRef<number | null>(null);
  const yukle = useCallback(async () => {
    if (!kurumId) return;
    const no = ++istekNo.current;
    const { bas, bit } = yilAraligi(yil);
    try {
      const liste = await takvimListesi(kurumId, bas, bit);
      // Aşama 728: boş geldiyse bölüm kapatılmış olabilir (oturum başında açıktı)
      const acik = liste.length ? true : await takvimBolumuAcik(kurumId);
      if (no !== istekNo.current) return;
      setBolumKapali(acik === false);
      setKayitlar(liste);
      listeYili.current = yil;
      setHata(null);
    } catch (e: any) {
      if (no !== istekNo.current) return;
      if (listeYili.current !== yil) {
        setKayitlar([]);
        listeYili.current = yil;
      }
      setHata(e?.message || 'Takvim okunamadı.');
    } finally {
      if (no === istekNo.current) setYukleniyor(false);
    }
  }, [kurumId, yil]);
  useEffect(() => {
    setYukleniyor(true);
    void yukle();
  }, [yukle]);
  useEffect(() => takvimCanliDinle(kurumId, () => void yukle()), [kurumId, yukle]);

  // Aşama 641: tatil günleri seçili eğitim yılı için bir kez okunur.
  // Aşama 726: sayfa açılınca okunur (liste görünümünde ay başlığında, etkinlik penceresinde "tatil günü" uyarısında da
  // kullanılır); okunamazsa sessizce boş sayılmaz, küçük bir not gösterilir.
  const [tatilHatasi, setTatilHatasi] = useState(false);
  useEffect(() => {
    if (!kurumId) return;
    let canli = true;
    const { bas, bit } = yilAraligi(yil);
    tatilListesi(kurumId, bas)
      .then((l) => {
        if (!canli) return;
        setTatiller(new Map(l.filter((t) => t.tarih <= bit).map((t) => [t.tarih, t.aciklama || 'Tatil'])));
        setTatilHatasi(false);
      })
      .catch(() => {
        if (!canli) return;
        setTatiller(new Map());
        setTatilHatasi(true);
      });
    return () => {
      canli = false;
    };
  }, [kurumId, yil]);

  // Aşama 641: öğretmenin işaretlemesi beklenen etkinlikler (ana sayfadaki AktDurumBekleyen ile aynı kaynak); durum değişince yenilenir
  useEffect(() => {
    if (!kurumId || idare) return;
    let canli = true;
    void durumBekleyenlerim().then((k) => canli && setBanaDusen(k));
    return () => {
      canli = false;
    };
  }, [kurumId, idare, durumlar]);

  const hepsi = useMemo(() => etkinlikler(kayitlar), [kayitlar]);
  // Aşama 723: iptal edilen etkinlik listede kalır (üstü çizili) ama çakışmaya, haftaya, aya ve kontrol bekleyene sayılmaz
  const iptalKeys = useMemo(() => new Set(hepsi.filter((g) => durumBul(durumlar, g).durum?.durum === 'iptal').map((g) => g.key)), [hepsi, durumlar]);
  const iptalMi = (g: AktEtkinlik) => iptalKeys.has(g.key);
  const bugunS = tarihYaz(bugun());
  const hafta = useMemo(() => {
    const p = pazartesi(bugun());
    return { bas: tarihYaz(p), bit: tarihYaz(gunEkle(p, 6)) };
  }, []);
  // Aşama 330: aynı gün kaç salon / okul dışı etkinliği var (çakışma = 2 ve üstü)
  const { salonGun, disGun } = useMemo(() => {
    const salon: Record<string, number> = {};
    const dis: Record<string, number> = {};
    hepsi.forEach((g) =>
      !iptalKeys.has(g.key) &&
      gunleri(g).forEach((t) => {
        if (g.salon) salon[t] = (salon[t] || 0) + 1;
        if (g.yer === 'dis') dis[t] = (dis[t] || 0) + 1;
      })
    );
    return { salonGun: salon, disGun: dis };
  }, [hepsi, iptalKeys]);
  const salonCakisir = (g: AktEtkinlik) => !iptalMi(g) && g.salon && gunleri(g).some((t) => salonGun[t] > 1);
  const disCakisir = (g: AktEtkinlik) => !iptalMi(g) && g.yer === 'dis' && gunleri(g).some((t) => disGun[t] > 1);
  const kademeleri = useMemo(() => new Map(hepsi.map((g) => [g.key, etkinlikKademeleri(g)])), [hepsi]);
  const ayBas = bugunS.slice(0, 8) + '01';
  const aySon = tarihYaz(new Date(bugun().getFullYear(), bugun().getMonth() + 1, 0));
  // Aşama 375: sorusu gelmiş, işaretlenmemiş · 724: zümresiz etkinliğin sorusu idareye gelir
  const durumBekliyor = (g: AktEtkinlik) => (!!g.zumre || (idare && !g.kontrol)) && !iptalMi(g) && !durumBul(durumlar, g).durum && soruGunu(g) <= bugunS;
  const odakUyar: Record<Exclude<Odak, ''>, (g: AktEtkinlik) => boolean> = {
    hafta: (g) => !iptalMi(g) && !g.ayIcinde && araliktaMi(g, hafta.bas, hafta.bit),
    ay: (g) => !iptalMi(g) && araliktaMi(g, ayBas, aySon),
    cakisma: (g) => disCakisir(g) || salonCakisir(g),
    kontrol: (g) => !iptalMi(g) && sonGun(g) < bugunS && !g.kontrol,
    bana: (g) => banaDusen.has(durumKey(g.tarih, g.ad, g.zumre)),
  };
  // Süzgeç sırası: kademe + sınıf + zümre (taban) → kart seçimi → ay → kapsam → yer
  // Aşama 722: sınıf süzgeci "Bütün sınıflar" etkinliklerini ve eski yazımları ("5-6-7. SINIF") da gösterir
  const sinifZumreUyar = (g: AktEtkinlik) => (!fSinif || sinifiKapsar(g.siniflar, fSinif)) && (!fZumre || buyuk(g.zumre) === fZumre);
  const taban = (g: AktEtkinlik) => (!kademe || !!kademeleri.get(g.key)?.has(kademe)) && sinifZumreUyar(g);
  const odakta = (g: AktEtkinlik) => !odak || odakUyar[odak](g);
  const kapsamUyar = (g: AktEtkinlik) => !fKapsam || g.kapsam === fKapsam;
  const yerUyar = (g: AktEtkinlik) => !fYer || g.yer === fYer;
  // Salon ve servis bütün okulun ortak işi: çakışma görünümünde kademe / sınıf / zümre süzgeci uygulanmaz (çakışan iki taraf da görünsün)
  const cakismaGorunumu = odak === 'cakisma';
  const tabanda = (g: AktEtkinlik) => cakismaGorunumu || taban(g);
  const uyar = (g: AktEtkinlik) => taban(g) && kapsamUyar(g) && yerUyar(g);
  // Aşama 327: zümre listesi = bilinen zümreler + takvimde geçen başka zümre adları (sayısıyla)
  const zumreler = useMemo(() => {
    const say = new Map<string, number>();
    hepsi.forEach((g) => g.zumre && say.set(buyuk(g.zumre), (say.get(buyuk(g.zumre)) || 0) + 1));
    const ek = [...say.keys()].filter((z) => !(ZUMRELER as readonly string[]).includes(z)).sort((a, b) => a.localeCompare(b, 'tr'));
    return [...ZUMRELER, ...ek].map((z) => ({ z, n: say.get(z) || 0 }));
  }, [hepsi]);
  const ayOf = (g: AktEtkinlik) => tarihCoz(g.tarih).getMonth() + 1;
  const ayda = (g: AktEtkinlik) => !!odak || !ay || ayOf(g) === ay;
  const suzulmus = hepsi.filter((g) => tabanda(g) && kapsamUyar(g) && yerUyar(g) && odakta(g));
  const gorunen = tek ? hepsi.filter((g) => g.key === tek) : suzulmus.filter(ayda);
  // Aşama 641: ay görünümünün ayı — şeritte "Tümü" seçiliyse bugünün ayı (yıl içindeyse), değilse Eylül
  const izgaraAyi = ay || (yilAraligi(yil).bas <= bugunS && bugunS <= yilAraligi(yil).bit ? tarihCoz(bugunS).getMonth() + 1 : 9);
  const izgaraYili = ayinYili(yil, izgaraAyi);
  // Aşama 727: Ağustos (15'inden sonra) ve Temmuz (14'üne kadar) şeritte yalnız etkinlik varsa ya da bugün o aydaysa görünür
  const yazAyiVar = (m: number) => izgaraAyi === m || ay === m || hepsi.some((g) => ayOf(g) === m);
  const seritAylari = [...(yazAyiVar(8) ? [8] : []), ...OKUL_AYLARI, ...(yazAyiVar(7) ? [7] : [])];
  const izgaraAyBas = `${izgaraYili}-${String(izgaraAyi).padStart(2, '0')}-01`;
  const izgaraAySon = tarihYaz(new Date(izgaraYili, izgaraAyi, 0));
  const izgaraGunu = seciliGun >= izgaraAyBas && seciliGun <= izgaraAySon ? seciliGun : bugunS >= izgaraAyBas && bugunS <= izgaraAySon ? bugunS : izgaraAyBas;
  // Aşama 329: seçim yalnız ekranda görünen etkinliklerde geçerli (süzgeç değişince gizlenen seçili kalmaz)
  const secili = gorunen.filter((g) => secim.has(g.key));
  const hepsiSecili = gorunen.length > 0 && secili.length === gorunen.length;
  const sec = (k: string) =>
    setSecim((p) => {
      const n = new Set(p);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const tumunuSec = () => setSecim(hepsiSecili ? new Set() : new Set(gorunen.map((g) => g.key)));
  const sil = async (liste: AktEtkinlik[]) => {
    if (!liste.length || siliniyor) return false;
    const ok = await appConfirm({
      title: `${liste.length} etkinlik silinsin mi?`,
      message: `${liste.length === 1 ? `"${baslik(liste[0].ad)}"` : 'Seçilen etkinlikler'} bütün sınıflarıyla takvimden silinir. Bu işlem geri alınamaz.`,
      confirmText: 'Sil',
      danger: true,
    });
    if (!ok) return false;
    setSiliniyor(true);
    try {
      const n = await etkinlikleriSil(liste.flatMap((g) => g.ids));
      setSecim(new Set());
      setBildirim({ tone: 'ok', text: `${liste.length} etkinlik silindi (${n} sınıf kaydı).` });
      await yukle();
      return true;
    } catch (e: any) {
      setBildirim({ tone: 'err', text: e?.message || 'Silinemedi.' });
      return false;
    } finally {
      setSiliniyor(false);
    }
  };

  const kontrolDegis = async (g: AktEtkinlik) => {
    try {
      await kontrolIsaretle(g.ids, !g.kontrol);
      setAyrinti((a) => (a && a.key === g.key ? { ...a, kontrol: !g.kontrol } : a)); // panel hemen güncellenir
      await yukle();
    } catch (e: any) {
      setBildirim({ tone: 'err', text: e?.message || 'Kaydedilemedi.' });
    }
  };

  if (!kurumId) {
    return <EmptyState icon={CalendarRange} title="Akademik takvim kuruma bağlı çalışır" description="Bu bölüm yalnız açıldığı kurumda kullanılır." />;
  }

  const yillar = [egitimYili() - 1, egitimYili(), egitimYili() + 1];
  const say = (f: (g: AktEtkinlik) => boolean) => hepsi.filter(f).length;
  const kademeSec = (k: '' | AktKademe) => {
    setKademe(k);
    if (k && fSinif && !KADEMELER[k].siniflar.includes(fSinif)) setFSinif('');
    if (k && fZumre && !KADEMELER[k].zumreler.includes(fZumre)) setFZumre('');
  };
  const odakSec = (o: Odak) => {
    setTek(null);
    setOdak((p) => (p === o ? '' : o));
  };
  const cakisanGun = (gun: Record<string, number>, f: (g: AktEtkinlik) => boolean) =>
    new Set(hepsi.filter(f).flatMap((g) => gunleri(g).filter((t) => gun[t] > 1))).size;
  const sinifSecenek = kademe ? KADEMELER[kademe].siniflar : SINIFLAR;
  const zumreSecenek = kademe ? zumreler.filter(({ z }) => KADEMELER[kademe].zumreler.includes(z)) : zumreler;
  const segSay = (f: (g: AktEtkinlik) => boolean) => say((g) => tabanda(g) && odakta(g) && ayda(g) && f(g));
  const sayiEk = (n: number) => <span className="tabular-nums font-medium text-subtle">({n})</span>;
  const kademeAdi = (k: AktKademe) => (telefon ? KADEMELER[k].ad.slice(0, 3) + '.' : KADEMELER[k].ad);
  // Aşama 725: telefonda açık süzgeç sayısı düğmede görünür
  const suzgecSayisi = [fSinif, fZumre, fKapsam, fYer].filter(Boolean).length;
  // Aşama 725: ay şeridi telefonda seçili aya (yoksa bu aya) kendiliğinden kayar; sayfa dikeyde oynamaz
  const seritAyi = gorunum === 'ay' ? izgaraAyi : ay || tarihCoz(bugunS).getMonth() + 1;
  useEffect(() => {
    const kap = aySeridi.current;
    const btn = kap?.querySelector<HTMLElement>(`#akt-ay-${seritAyi}`);
    if (!kap || !btn || kap.scrollWidth <= kap.clientWidth) return;
    kap.scrollLeft = btn.offsetLeft - (kap.clientWidth - btn.offsetWidth) / 2;
  }, [seritAyi, gorunum]);

  // ------------------------------------------------------------------ satır (liste ve ay görünümü altındaki günler aynı satırı kullanır)
  const satir = (g: AktEtkinlik, i: number, liste: AktEtkinlik[]) => {
    // Aşama 330: çakışma görünümünde aynı gün bir başlık altında
    const gunBasi = cakismaGorunumu && gorunum === 'liste' && (i === 0 || liste[i - 1].tarih !== g.tarih);
    const buHafta = !g.ayIcinde && araliktaMi(g, hafta.bas, hafta.bit);
    const buAy = g.ayIcinde && araliktaMi(g, bugunS, bugunS); // Aşama 327
    const gecti = sonGun(g) < bugunS && !buHafta;
    const dr = durumBul(durumlar, g).durum; // Aşama 723: zümresiz etkinliğin durumunu idare işaretleyebilir
    const cakisir = disCakisir(g) || salonCakisir(g);
    const meta = [siniflarYazi(g.siniflar), g.birim && baslik(g.birim), g.zumre && baslik(g.zumre)].filter(Boolean).join(' · ');
    return (
      <React.Fragment key={g.key}>
        {gunBasi && (
          <li className="pt-3 pb-1 text-xs font-bold uppercase tracking-wider text-warning-fg" aria-hidden>
            {tarihCoz(g.tarih).getDate()} {AY_ADLARI[tarihCoz(g.tarih).getMonth()]} · çakışma
          </li>
        )}
        <li className={cx('flex items-center gap-3 py-1.5', gecti && !secim.has(g.key) && 'gecmis-satir')} /* Aşama 623: geçmiş etkinlik ayırt edilir ama okunur · Aşama 769: saydamlık yerine soluk renk (opacity-80 yazıları 3,3:1'e düşürüyordu) */>
          {yonetir && gorunum === 'liste' && <SecKutusu durum={secim.has(g.key)} onClick={() => sec(g.key)} etiket={`${baslik(g.ad)} seç`} />}
          <button
            type="button"
            id={`akt-satir-${g.ids[0]}`}
            className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-xl -mx-1 px-1 py-1 hover:bg-surface-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            onClick={() => setAyrinti(g)}
            aria-label={`${baslik(g.ad)}, ${gunAraligiYazi(g)}, ayrıntı`}
          >
            <DtKutu tarih={g.tarih} bitis={g.bitis} ayIcinde={g.ayIcinde} vurgu={(buHafta && !gecti) || buAy} />
            <span className="min-w-0 flex-1">
              <b className={cx('block text-sm font-semibold truncate', iptalMi(g) ? 'text-muted line-through' : 'text-fg')}>{baslik(g.ad)}</b>
              <span className="block text-xs text-muted truncate mt-0.5">{meta}</span>
              {/* Aşama 641: telefonda çip yerine renk noktası (kapsam/yer + çakışma) */}
              <span className="flex md:hidden flex-wrap items-center gap-1 mt-1">
                <span className={cx('w-1.5 h-1.5 rounded-full', NOKTA[etkinlikTonu(g)])} />
                {/* Aşama 725: telefonda da çakışma ve bekleyen durum yazıyla (yalnız renk noktası anlaşılmıyordu) */}
                {cakisir && <span className="ui-chip ui-chip-warning">Çakışıyor</span>}
                {dr ? <DurumCip durum={dr.durum} /> : durumBekliyor(g) && <span className="ui-chip ui-chip-danger">Durum bekliyor</span>}
              </span>
            </span>
            <span className="hidden md:flex flex-wrap justify-end gap-1.5 shrink-0 max-w-[55%]">
              {buHafta && !gecti && <span className="ui-chip ui-chip-brand">Bu hafta</span>}
              {g.ayIcinde && <span className={cx('ui-chip', buAy ? 'ui-chip-brand' : 'ui-chip-neutral')}>{buAy ? 'Bu ay' : 'Ay içinde'}</span>}
              {disCakisir(g) && <span className="ui-chip ui-chip-warning">Okul dışı çakışıyor</span>}
              {salonCakisir(g) && <span className="ui-chip ui-chip-warning">Salon çakışıyor</span>}
              {dr ? <DurumCip durum={dr.durum} /> : durumBekliyor(g) && <span className="ui-chip ui-chip-danger">Durum bekliyor</span>}
              {idare && g.kontrol && <span className="ui-chip ui-chip-success">Kontrol edildi</span>}
              <span className={cx('ui-chip', g.kapsam === 'veli' ? 'ui-chip-warning' : g.kapsam === 'ogretmen' ? 'ui-chip-success' : 'ui-chip-brand')}>{KAPSAM_AD[g.kapsam]}</span>
              {g.yer === 'dis' ? (
                <span className="ui-chip ui-chip-info">
                  <MapPin className="w-3 h-3" /> Okul dışı
                </span>
              ) : (
                g.salon && (
                  <span className="ui-chip ui-chip-neutral">
                    <Mic2 className="w-3 h-3" /> Salon
                  </span>
                )
              )}
            </span>
          </button>
        </li>
      </React.Fragment>
    );
  };
  const satirlar = (liste: AktEtkinlik[]) => <ul className="divide-y divide-line">{liste.map((g, i) => satir(g, i, liste))}</ul>;

  // ------------------------------------------------------------------ sayı kartları (Aşama 641; sayılar seçili kademe / sınıf / zümreye göre)
  const kartlar = [
    { k: 'hafta' as const, ad: 'Bu Hafta', icon: CalendarDays, tone: 'brand' as const, n: say((g) => taban(g) && odakUyar.hafta(g)), alt: gunAraligiYazi({ tarih: hafta.bas, bitis: hafta.bit }) },
    { k: 'ay' as const, ad: 'Bu Ay', icon: CalendarRange, tone: 'brand' as const, n: say((g) => taban(g) && odakUyar.ay(g)), alt: `${AY_ADLARI[tarihCoz(bugunS).getMonth()]} ${tarihCoz(bugunS).getFullYear()}` },
    {
      k: 'cakisma' as const,
      ad: 'Çakışma',
      icon: AlertTriangle,
      tone: 'warning' as const,
      n: say(odakUyar.cakisma),
      alt: `${cakisanGun(disGun, disCakisir)} gün okul dışı · ${cakisanGun(salonGun, salonCakisir)} gün salon`,
    },
    idare
      ? { k: 'kontrol' as const, ad: 'Kontrol Bekleyen', icon: ClipboardCheck, tone: 'danger' as const, n: say((g) => taban(g) && odakUyar.kontrol(g)), alt: 'Geçmiş, kontrol edilmemiş' }
      : { k: 'bana' as const, ad: 'Bana Düşen', icon: CalendarCheck, tone: 'danger' as const, n: say((g) => taban(g) && odakUyar.bana(g)), alt: 'Durumunu işaretleyin' },
  ];

  const yonetimMenusu = [
    { label: 'Şablon indir', icon: Download, onClick: () => void takvimSablonIndir(yil), id: 'akt-sablon' },
    { label: 'Zümre üyeleri', icon: Users, onClick: () => setZumreAcik(true), id: 'akt-zumreler' },
    // Aşama 726: tatil günleri buradan da (Ders programı kapalı kurumda tek yol); "Ders programı" görev alanı gerekir
    { label: 'Tatil günleri', icon: CalendarOff, onClick: () => setTatilAcik(true), id: 'akt-tatiller', show: dataService.idareAlan('ders') },
    { label: 'Excel yükle', icon: Upload, onClick: () => setExcelAcik(true), id: 'akt-excel-menu', show: telefon },
  ];

  const ayIciListe = gorunum === 'ay' ? suzulmus.filter((g) => g.ayIcinde && ayOf(g) === izgaraAyi) : [];
  const gunListe = gorunum === 'ay' ? suzulmus.filter((g) => gundeMi(g, izgaraGunu)) : [];
  const gunD = tarihCoz(izgaraGunu);

  return (
    <div className="space-y-5" id="akademik-takvim">
      <PageHeader
        icon={CalendarRange}
        title="Akademik Takvim"
        description={
          idare
            ? `${yilAdi(yil)} eğitim öğretim yılı · ${hepsi.length} etkinlik`
            : `${yilAdi(yil)} · zümrenizin ve okul geneli etkinlikler · salt okunur`
        }
        actions={
          <>
            <div className="w-40">
              <SelectBox id="akt-yil" aria-label="Eğitim öğretim yılı" value={yil} onChange={(e) => setYil(Number(e.target.value))}>
                {yillar.map((y) => (
                  <option key={y} value={y}>
                    {yilAdi(y)}
                  </option>
                ))}
              </SelectBox>
            </div>
            {yonetir && (
              <>
                <MoreMenu items={yonetimMenusu} label={telefon ? undefined : 'Diğer'} ariaLabel="Diğer: şablon, zümre üyeleri, tatil günleri" id="akt-diger" sheetTitle="Akademik Takvim" />
                <button type="button" id="akt-ekle" className={cx(BTN, 'w-28', telefon ? 'ui-btn-primary' : 'ui-btn-secondary')} onClick={() => setDuzenle('yeni')}>
                  <Plus className="w-3.5 h-3.5" /> {telefon ? 'Ekle' : 'Etkinlik Ekle'}
                </button>
                {!telefon && (
                  <button type="button" id="akt-excel" className={cx(BTN, 'w-28 ui-btn-primary')} onClick={() => setExcelAcik(true)}>
                    <Upload className="w-3.5 h-3.5" /> Excel Yükle
                  </button>
                )}
              </>
            )}
          </>
        }
      />

      {tatilHatasi && (
        <p className="text-xs text-muted" id="akt-tatil-hata">
          Tatil günleri okunamadı; takvimde tatiller görünmeyebilir.
        </p>
      )}
      {hata && (
        <div role="alert" className="rounded-xl px-4 py-2.5 text-xs font-semibold bg-danger-soft text-danger-fg flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {hata}
        </div>
      )}

      {/* Aşama 641: dört sayı kartı (karta basınca süzgeç olur; tekrar basınca kalkar) */}
      {/* Aşama 725: telefonda tek sıra, yana kaydırılır (iki sıra kart ilk etkinliği ekranın altına itiyordu) */}
      <div className="grid grid-flow-col auto-cols-[46%] overflow-x-auto snap-x sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 items-stretch -mx-1 px-1 pb-1 sm:pb-0">
        {kartlar.map((c) => (
          <StatCard
            key={c.k}
            id={`akt-odak-${c.k}`}
            label={c.ad}
            value={<span className={cx(c.n > 0 && c.tone === 'warning' && 'text-warning-fg', c.n > 0 && c.tone === 'danger' && 'text-danger-fg')}>{c.n}</span>}
            hint={<span className="block truncate">{c.alt}</span>}
            icon={c.icon}
            tone={c.tone}
            pressed={odak === c.k}
            onClick={() => odakSec(c.k)}
            className="h-full snap-start"
          />
        ))}
      </div>

      <Panel padded={false}>
        <div className="p-4 sm:p-5 space-y-3 border-b border-line">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              size="sm"
              value={gorunum}
              onChange={gorunumSec}
              items={[
                { value: 'liste', label: 'Liste', icon: List, id: 'akt-gorunum-liste' },
                { value: 'ay', label: 'Ay', icon: LayoutGrid, id: 'akt-gorunum-ay' },
              ]}
            />
            <span className="hidden lg:block flex-1" />
            <Segmented
              size="sm"
              value={kademe}
              onChange={kademeSec}
              items={[
                { value: '' as const, label: telefon ? 'Tümü' : 'Tüm okul', id: 'akt-kademe-tumu' },
                ...(Object.keys(KADEMELER) as AktKademe[]).map((k) => ({ value: k, label: kademeAdi(k), id: `akt-kademe-${k}` })),
              ]}
            />
          </div>
          {/* Aylar: eşit genişlikte, altında etkinlik sayısı (Aşama 641: ay görünümünde "Tümü" yok, seçilen ay ızgarada) */}
          <div ref={aySeridi} className="relative grid grid-flow-col auto-cols-[64px] sm:auto-cols-fr gap-1 p-1 rounded-xl bg-surface-2 border border-line overflow-x-auto" role="tablist" aria-label="Ay">
            {(gorunum === 'ay' ? seritAylari : [0, ...seritAylari]).map((m) => {
              const n = hepsi.filter((g) => uyar(g) && (!m || ayOf(g) === m)).length;
              const aktif = gorunum === 'ay' ? m === izgaraAyi : !odak && ay === m;
              const simdi = m === tarihCoz(bugunS).getMonth() + 1;
              return (
                <button
                  data-serbest="takvim hücresi"
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={aktif}
                  id={`akt-ay-${m}`}
                  onClick={() => (setAy(m), gorunum === 'liste' && setOdak(''))}
                  className={cx(
                    'h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors cursor-pointer',
                    aktif ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg',
                    !n && !aktif && 'text-subtle' // Aşama 623: etkinliksiz ay saydam değil, soluk renkte
                  )}
                >
                  <span className="flex items-center gap-1">
                    {m ? AY_KISA[m - 1] : 'Tümü'}
                    {simdi && <span className="w-1 h-1 rounded-full bg-brand" aria-label="bu ay" />}
                  </span>
                  <span className={cx('text-2xs tabular-nums', aktif ? 'text-brand-fg' : 'text-subtle')}>{n || '–'}</span>
                </button>
              );
            })}
          </div>
          {telefon && (
            <button
              type="button"
              id="akt-suzgec"
              aria-expanded={suzgecAcik}
              aria-controls="akt-suzgecler"
              className={cx(BTN, 'w-full', 'ui-btn-secondary', suzgecSayisi > 0 && 'border-brand text-brand-fg')}
              data-serbest="telefonda tam genişlik süzgeç düğmesi"
              onClick={() => setSuzgecAcik((a) => !a)}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> {suzgecAcik ? 'Süzgeçleri gizle' : 'Süzgeç'}
              {suzgecSayisi > 0 && ` (${suzgecSayisi})`}
            </button>
          )}
          {(!telefon || suzgecAcik) && (
          <div className="flex flex-wrap items-center gap-2" id="akt-suzgecler">
            {/* Aşama 641: telefonda iki kutu yan yana yarım genişlik (sabit genişlikte yazı kesiliyordu) */}
            <div className="w-[calc(50%-0.25rem)] sm:w-40">
              <SelectBox id="akt-sinif" aria-label="Sınıf" value={fSinif} onChange={(e) => setFSinif(e.target.value)}>
                <option value="">Bütün sınıflar</option>
                {sinifSecenek.map((s) => (
                  <option key={s} value={s}>
                    {sinifAdi(s)}
                  </option>
                ))}
              </SelectBox>
            </div>
            {/* Aşama 327: zümre süzgeci (Aşama 330: seçili kademenin zümreleri) */}
            <div className="w-[calc(50%-0.25rem)] sm:w-52">
              <SelectBox id="akt-zumre-suzgec" aria-label="Zümre" value={fZumre} onChange={(e) => setFZumre(e.target.value)}>
                <option value="">{kademe ? `${KADEMELER[kademe].ad} zümreleri` : telefon ? 'Tüm zümreler' : 'Bütün zümreler'}</option>
                {zumreSecenek.map(({ z, n }) => (
                  <option key={z} value={z}>
                    {baslik(z)}
                    {n ? ` (${n})` : ''}
                  </option>
                ))}
              </SelectBox>
            </div>
            <Segmented
              size="sm"
              className="max-w-full overflow-x-auto flex-nowrap [&>button]:shrink-0" /* Aşama 728: 4 seçenek telefonda tek satır, kayar */
              value={fKapsam}
              onChange={setFKapsam}
              items={[
                { value: '', label: 'Tümü', badge: sayiEk(segSay(yerUyar)), id: 'akt-kapsam-tumu' },
                { value: 'ogrenci', label: 'Öğrenci', badge: sayiEk(segSay((g) => yerUyar(g) && g.kapsam === 'ogrenci')), id: 'akt-kapsam-ogrenci' },
                { value: 'veli', label: 'Veli', badge: sayiEk(segSay((g) => yerUyar(g) && g.kapsam === 'veli')), id: 'akt-kapsam-veli' },
                // Aşama 728: öğretmen etkinliği yalnız takvimde varsa süzgeçte görünür
                ...(hepsi.some((g) => g.kapsam === 'ogretmen') || fKapsam === 'ogretmen'
                  ? [{ value: 'ogretmen' as const, label: 'Öğretmen', badge: sayiEk(segSay((g) => yerUyar(g) && g.kapsam === 'ogretmen')), id: 'akt-kapsam-ogretmen' }]
                  : []),
              ]}
            />
            <Segmented
              size="sm"
              value={fYer}
              onChange={setFYer}
              items={[
                { value: '', label: 'Tümü', badge: sayiEk(segSay(kapsamUyar)), id: 'akt-yer-tumu' },
                { value: 'ic', label: 'Okul içi', badge: sayiEk(segSay((g) => kapsamUyar(g) && g.yer === 'ic')), id: 'akt-yer-ic' },
                { value: 'dis', label: 'Okul dışı', badge: sayiEk(segSay((g) => kapsamUyar(g) && g.yer === 'dis')), id: 'akt-yer-dis' },
              ]}
            />
          </div>
          )}
        </div>

        {/* Aşama 337: ana sayfadan gelen tek etkinlik */}
        {tek && (
          <div className="flex items-center gap-3 px-4 sm:px-5 h-12 border-b border-line bg-brand-soft/60" role="status" id="akt-tek">
            <span className="text-xs font-semibold text-brand-fg truncate">Seçilen etkinlik gösteriliyor</span>
            <button type="button" id="akt-tek-temizle" className={cx(BTN, 'w-28 ui-btn-secondary ml-auto')} onClick={() => setTek(null)}>
              Bütün takvim
            </button>
          </div>
        )}
        {/* Aşama 330 · 641: karttan seçilen görünüm */}
        {odak && !tek && (
          <div className="flex items-center gap-3 px-4 sm:px-5 h-11 border-b border-line bg-brand-soft/60" role="status">
            <span className="text-xs font-semibold text-brand-fg truncate">
              {odak === 'ay' ? `Bu ay · ${AY_ADLARI[tarihCoz(bugunS).getMonth()]}` : ODAK_ADI[odak]} · {suzulmus.length} etkinlik
            </span>
            <button type="button" id="akt-odak-temizle" className={cx(BTN, 'w-28 ui-btn-secondary ml-auto')} onClick={() => setOdak('')}>
              Temizle
            </button>
          </div>
        )}
        {/* Aşama 329: toplu seçim ve silme (liste görünümü) */}
        {yonetir && gorunum === 'liste' && !yukleniyor && gorunen.length > 0 && (
          <div className={cx('flex items-center gap-3 px-4 sm:px-5 h-12 border-b border-line transition-colors', secili.length ? 'bg-brand-soft/50' : 'bg-surface-2/60')}>
            <SecKutusu id="akt-tumunu-sec" durum={hepsiSecili ? true : secili.length ? 'mixed' : false} onClick={tumunuSec} etiket={hepsiSecili ? 'Seçimi kaldır' : 'Görünen etkinliklerin hepsini seç'} />
            <span className="text-xs font-semibold text-fg-2 tabular-nums whitespace-nowrap">
              {secili.length ? (
                <>
                  {secili.length}
                  <span className="hidden sm:inline"> / {gorunen.length} etkinlik</span> seçildi
                </>
              ) : (
                `Tümünü seç · ${gorunen.length} etkinlik`
              )}
            </span>
            {secili.length > 0 && (
              <span className="ml-auto flex items-center gap-2">
                <button type="button" className={cx(BTN, 'w-28 ui-btn-secondary')} onClick={() => setSecim(new Set())} disabled={siliniyor}>
                  Vazgeç
                </button>
                <button type="button" id="akt-secili-sil" className={cx(BTN, 'w-28 ui-btn-danger')} onClick={() => void sil(secili)} disabled={siliniyor}>
                  <Trash2 className="w-3.5 h-3.5" /> {siliniyor ? 'Siliniyor…' : 'Sil'}
                </button>
              </span>
            )}
          </div>
        )}
        {yukleniyor ? (
          <Yukleniyor metin="Takvim yükleniyor…" className="p-5" />
        ) : !hepsi.length && bolumKapali ? (
          <EmptyState icon={CalendarRange} title="Akademik takvim bu kurumda kapatıldı" description="Bölüm kurum ayarlarından kapatılmış. Sayfa yenilenince menüden de kalkar." />
        ) : !hepsi.length ? (
          <EmptyState
            icon={CalendarRange}
            title={`${yilAdi(yil)} takvimi henüz yüklenmedi`}
            description={yonetir ? 'Kurumun Excel takvimini yükleyin ya da etkinlikleri tek tek ekleyin.' : 'Takvim kurum yönetimi tarafından yüklenecek.'}
            action={
              yonetir ? (
                <button type="button" className={cx(BTN, 'w-28 ui-btn-primary')} onClick={() => setExcelAcik(true)}>
                  <Upload className="w-3.5 h-3.5" /> Excel Yükle
                </button>
              ) : undefined
            }
          />
        ) : gorunum === 'ay' && !tek ? (
          <>
            {/* Aşama 641: ay görünümü */}
            <AyIzgarasi yil={izgaraYili} ay={izgaraAyi} etkinlikler={suzulmus} tatiller={tatiller} bugunS={bugunS} seciliGun={izgaraGunu} onGun={setSeciliGun} iptal={iptalKeys} />
            {ayIciListe.length > 0 && (
              <section className="px-4 sm:px-5 py-3 border-t border-line" aria-labelledby="akt-ay-ici">
                <h3 id="akt-ay-ici" className="ui-eyebrow py-1">
                  {AY_ADLARI[izgaraAyi - 1]} içinde · günü belli değil
                </h3>
                {satirlar(ayIciListe)}
              </section>
            )}
            <section className="px-4 sm:px-5 py-3 border-t border-line" aria-labelledby="akt-secili-gun" aria-live="polite">
              <h3 id="akt-secili-gun" className="ui-eyebrow py-1">
                {gunD.getDate()} {AY_ADLARI[gunD.getMonth()]} {['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'][gunD.getDay()]}
                {tatiller.get(izgaraGunu) ? ` · ${tatiller.get(izgaraGunu)}` : ''}
              </h3>
              {gunListe.length ? satirlar(gunListe) : <p className="py-2 text-xs text-muted">Bu gün etkinlik yok.</p>}
            </section>
            <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 sm:px-5 py-2.5 border-t border-line text-xs text-muted" aria-label="Renkler">
              <span className="inline-flex items-center gap-1.5">
                <span className={cx('w-2 h-2 rounded-full', NOKTA.ogrenci)} /> Öğrenci
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={cx('w-2 h-2 rounded-full', NOKTA.veli)} /> Veli
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={cx('w-2 h-2 rounded-full', NOKTA.dis)} /> Okul dışı
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={cx('w-2 h-2 rounded-full', NOKTA.ogretmen)} /> Öğretmen
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-surface-2 border border-line-strong" /> Tatil
              </span>
            </div>
          </>
        ) : !gorunen.length ? (
          <EmptyState icon={CalendarRange} title="Bu seçimde etkinlik yok" description={odak ? 'Bu kartta gösterilecek etkinlik yok.' : 'Ayı ya da süzgeci değiştirin.'} />
        ) : (
          seritAylari.map((m) => {
            const liste = gorunen.filter((g) => ayOf(g) === m);
            if (!liste.length) return null;
            return (
              <section key={m} className="px-4 sm:px-5 py-3 border-b border-line last:border-b-0" aria-labelledby={`akt-ay-baslik-${m}`}>
                <h3 id={`akt-ay-baslik-${m}`} className="flex items-baseline gap-2 py-1">
                  <span className="text-base font-bold text-fg">{AY_ADLARI[m - 1]}</span>
                  <span className="text-xs text-muted">
                    {ayinYili(yil, m)} · {liste.length} etkinlik
                  </span>
                </h3>
                {/* Aşama 726: o ayın tatil günleri liste görünümünde de */}
                {(() => {
                  const t = [...tatiller].filter(([g]) => Number(g.slice(5, 7)) === m).sort(([a], [b]) => a.localeCompare(b));
                  return t.length ? (
                    <p className="text-xs text-muted pb-1">
                      Tatil: {t.map(([g, ad]) => `${Number(g.slice(8, 10))} ${AY_ADLARI[m - 1]} ${ad}`).join(' · ')}
                    </p>
                  ) : null;
                })()}
                {satirlar(liste)}
              </section>
            );
          })
        )}
      </Panel>

      {/* Aşama 641: etkinlik ayrıntısı sağdan açılan panelde (telefonda alttan levha); durum işaretleme panelin içinde (375b) */}
      <AktEtkinlikPencere
        etkinlik={ayrinti}
        onClose={() => setAyrinti(null)}
        yan
        ek={
          ayrinti && (disCakisir(ayrinti) || salonCakisir(ayrinti)) ? (
            <p className="mt-3 rounded-xl px-3 py-2 text-xs font-semibold bg-warning-soft text-warning-fg flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {disCakisir(ayrinti) ? 'Aynı gün başka okul dışı etkinlik var.' : 'Aynı gün konferans salonunda başka etkinlik var.'}
            </p>
          ) : undefined
        }
        footer={
          yonetir && ayrinti ? (
            <>
              <button
                type="button"
                id="akt-panel-sil"
                className={cx(BTN, 'w-24 ui-btn-danger-soft mr-auto')}
                disabled={siliniyor}
                onClick={() => void sil([ayrinti]).then((ok) => ok && setAyrinti(null))}
              >
                <Trash2 className="w-3.5 h-3.5" /> Sil
              </button>
              <button
                type="button"
                id="akt-panel-kontrol"
                aria-pressed={ayrinti.kontrol}
                className={cx(BTN, 'w-28', ayrinti.kontrol ? 'ui-btn-success' : 'ui-btn-secondary')}
                onClick={() => void kontrolDegis(ayrinti)}
                title="Etkinlik kontrol edildi mi"
              >
                <Check className="w-3.5 h-3.5" /> {ayrinti.kontrol ? 'Kontrol edildi' : 'Kontrol'}
              </button>
              <button
                type="button"
                id="akt-panel-duzenle"
                className={cx(BTN, 'w-24 ui-btn-primary')}
                onClick={() => {
                  setDuzenle(ayrinti);
                  setAyrinti(null);
                }}
              >
                <Pencil className="w-3.5 h-3.5" /> Düzenle
              </button>
            </>
          ) : undefined
        }
      />

      {yonetir && tatilVar && kurumId && (
        <Suspense fallback={null}>
          <TatilPenceresi acik={tatilAcik} kurumId={kurumId} onClose={() => setTatilAcik(false)} />
        </Suspense>
      )}
      {yonetir && etkinlikVar && (
        <Suspense fallback={null}>
          <EtkinlikPenceresi
            acik={duzenle !== null}
            etkinlik={duzenle && duzenle !== 'yeni' ? duzenle : null}
            yil={yil}
            hepsi={hepsi}
            tatiller={tatiller}
            onClose={() => setDuzenle(null)}
            onBitti={async (text) => {
              setDuzenle(null);
              setBildirim({ tone: 'ok', text });
              await yukle();
            }}
          />
        </Suspense>
      )}
      {yonetir && excelVar && (
        <Suspense fallback={null}>
          <ExcelPenceresi acik={excelAcik} yil={yil} kayitlar={kayitlar} onClose={() => setExcelAcik(false)} onYazildi={yukle} />
        </Suspense>
      )}
      {yonetir && zumreVar && (
        <Suspense fallback={null}>
          <ZumrelerPenceresi
            acik={zumreAcik}
            zumreler={zumreler}
            ilkZumre={fZumre}
            onClose={() => setZumreAcik(false)}
            onBitti={(text) => {
              setZumreAcik(false);
              setBildirim({ tone: 'ok', text });
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
