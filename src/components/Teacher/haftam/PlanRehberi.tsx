// ============================================================================
// Aşama 430: Haftam › PLAN REHBERİ — seçilen haftalık planın öğretmen için ders ders rehberi.
//  Sıradaki ders (şubenin yoklaması alınan ders sayısından: yoklama = işlendi), haftanın dersleri, adım adım ders akışı
//  (sor / tahtaya yaz / söyle / kitap / grup), derse girmeden, kilit soru, öğretmene öneriler, kaynaklar.
//  Şube bilgisi yalnız öğretmenin kendi girdiği şubelerdir (haftam_ilerleme, sql/430).
//  Aşama 431: geçen ders bu sınıfta (ders sonu notu), "önce tamamlayın", ders sonu notu (3 dokunuş), Ek öneri (yapay zekâ,
//  yalnız plan metni), Kendi notlarım.
//  Aşama 432: konuyla ilgili deneme başarısı (karnelerle aynı hesap): şube önerisi, göz kulak, sınıflara göre dikkat,
//  konu sonu rehberliğe öner.
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Backpack, Gamepad2, BookOpen, Check, ClipboardCheck, Clock, ExternalLink, FileQuestion, FileText, Lightbulb, ListChecks, NotebookPen, Play, Route, Eye, Sparkles, Target, Trash2, UsersRound } from 'lucide-react';
import { Panel, Segmented, cx } from '../../ui/kit';
import { lazyNamed, useEverTrue } from '../../../lib/lazyLoad';
import type { DersPlani } from '../../../lib/dersPlani/okuyucu';
import { dersKaynaklari, dersSuresi, dersinCiktisi, digerOneriler, hazirlik, ilkSoru, kilitSoru, kitapSayfalari, sayfaYazi, yanilgilar } from '../../../lib/dersPlani/rehber';
import { haftaYazi, isoGun, planDurumu, tarihAraligiYazi } from '../../../lib/dersPlani/hafta';
import { haftamEkSil, haftamEkler, haftamIlerleme, haftamNotlari, type HaftamBenim, type HaftamDersNotu, type HaftamEk, type HaftamPlanSatir, type SubeIlerleme } from '../../../services/haftamService';
import { dataService } from '../../../services/dataService';
import { hataBildir } from '../../../lib/bildirim';
import { setQuickFocus } from '../../../lib/quickFocus';
import { odevHazirla, oyunAraHazirla } from '../../../lib/haftamGecis';
import type { TeacherTabType } from '../../../types';
import { subeOnerisi } from '../../../lib/dersPlani/rehber';
import { hazirlikAnahtari, hazirlikOku, hazirlikYaz } from '../../../lib/dersPlani/dersDurumu';
import type { IlgiSonuc } from '../../../lib/dersPlani/denemeIlgi';
import { haftamDenemeOzeti, haftamOnerilerim, type EtutOnerisi } from '../../../services/haftamService';
import { SubeDikkat } from './SubeDikkat';
import { RehberligeOner } from './RehberligeOner';
import { BTN, EvreBlok, KAYNAK_AD, KAYNAK_IKON, Kutu, Not, dersRengi } from './parcalar';
import { trBugun } from '../../../lib/trSaat'; // Aşama 678

const Derste = lazyNamed<React.ComponentProps<typeof import('./Derste').Derste>>(() => import('./Derste'), 'Derste');
const DersBitti = lazyNamed<React.ComponentProps<typeof import('./DersBitti').DersBitti>>(() => import('./DersBitti'), 'DersBitti'); // Aşama 431
const OgrenciPaylasim = lazyNamed<React.ComponentProps<typeof import('./OgrenciPaylasim').OgrenciPaylasim>>(() => import('./OgrenciPaylasim'), 'OgrenciPaylasim'); // Aşama 484
const YzOneri = lazyNamed<React.ComponentProps<typeof import('./YzOneri').YzOneri>>(() => import('./YzOneri'), 'YzOneri'); // Aşama 431
const KILIT_YAZI: Record<string, string> = { hepsi: 'Hepsi doğru yaptı', cogu: 'Çoğu doğru yaptı', yarisi: 'Yarısı doğru yaptı', az: 'Azı doğru yaptı' }; // Aşama 482
const KALDI_YAZI: Record<string, string> = { tamam: 'Hepsi tamamlandı', yarim: 'İşleniş yarım kaldı', kapanis_yok: 'Kapanış yapılamadı' };
const GUN_KISA = ['', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export const PlanRehberi: React.FC<{
  satir: HaftamPlanSatir;
  plan: DersPlani;
  benim: HaftamBenim | null;
  surum: number;
  ilkDerste?: boolean;
  onGeri: () => void;
  /** Aşama 432: "Kendim etüt ver" için sayfa geçişi */
  onNavigate?: (tab: TeacherTabType) => void;
}> = ({ satir, plan, benim, surum, ilkDerste, onGeri, onNavigate }) => {
  const yilBas = benim?.yil_bas || satir.hafta_bas;
  const bugun = benim?.bugun || trBugun(); // Aşama 678: yedek yol da İstanbul tarihi
  const durum = planDurumu(bugun, satir.hafta_bas, satir.hafta_bit);
  const subeler = useMemo(
    () => benim?.dersler.find((d) => d.anahtar === satir.ders_anahtar && d.duzey === satir.sinif_duzeyi)?.siniflar.slice().sort((a, b) => a.ad.localeCompare(b.ad, 'tr')) || [],
    [benim, satir.ders_anahtar, satir.sinif_duzeyi]
  );
  const [ilerleme, setIlerleme] = useState<SubeIlerleme[]>([]);
  const [secilen, setSecilen] = useState<string>(''); // öğretmenin kendi seçtiği şube
  useEffect(() => {
    if (!subeler.length) return;
    let iptal = false;
    haftamIlerleme(satir.ders, satir.sinif_duzeyi, satir.hafta_bas, satir.hafta_bit)
      .then((l) => !iptal && setIlerleme(l))
      .catch(() => !iptal && setIlerleme([]));
    return () => {
      iptal = true;
    };
  }, [satir.ders, satir.sinif_duzeyi, satir.hafta_bas, satir.hafta_bit, subeler.length, surum]);
  // varsayılan şube: bugün dersi olan, yoksa ilk şube (öğretmen seçtiyse onun seçimi)
  const sube = useMemo(() => {
    if (secilen && subeler.some((s) => s.id === secilen)) return secilen;
    const bugunku = ilerleme.find((i) => i.program.some((p) => p.gun === isoGun(bugun)));
    return bugunku?.id || subeler[0]?.id || '';
  }, [secilen, subeler, ilerleme, bugun]);

  // Aşama 431: ders sonu notları ve kendi notlarım (yalnız kendi kayıtları; canlı sinyalle yenilenir)
  const benimAuth = dataService.getCurrentTeacher()?.auth_user_id || '';
  const [notlar, setNotlar] = useState<HaftamDersNotu[]>([]);
  const [ekler, setEkler] = useState<HaftamEk[]>([]);
  const [tazele, setTazele] = useState(0);
  // Aşama 432: deneme (yalnız Deneme bölümü açıksa) ve öneriler (yalnız Etütler açıksa)
  const denemeAcik = dataService.canUseTab('deneme');
  const etutAcik = dataService.canUseTab('etuts');
  const [onerilerim, setOnerilerim] = useState<EtutOnerisi[]>([]);
  const [deneme, setDeneme] = useState<IlgiSonuc | null>(null);
  const sinifIdleri = subeler.map((x) => x.id).join(',');
  useEffect(() => {
    if (!denemeAcik || !sinifIdleri) return;
    let iptal = false;
    haftamDenemeOzeti(satir, sinifIdleri.split(','), plan.ciktilar.map((c) => c.kod).filter(Boolean), bugun)
      .then((r) => !iptal && setDeneme(r))
      .catch(() => !iptal && setDeneme(null));
    return () => {
      iptal = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [satir.id, sinifIdleri, denemeAcik]);
  useEffect(() => {
    if (!benimAuth) return;
    let iptal = false;
    Promise.all([haftamNotlari(satir.id, benimAuth), haftamEkler(satir.id, benimAuth), etutAcik ? haftamOnerilerim(satir.id, benimAuth) : Promise.resolve([] as EtutOnerisi[])])
      .then(([a, b, c]) => {
        if (iptal) return;
        setNotlar(a);
        setEkler(b);
        setOnerilerim(c);
      })
      .catch(() => undefined);
    return () => {
      iptal = true;
    };
  }, [satir.id, benimAuth, surum, tazele]);
  const n = plan.dersler.length;
  const il = ilerleme.find((i) => i.id === sube);
  // Aşama 479: işlenen sayı geçmiş planda da gerçek sayıdır (yoklama ya da ders sonu notu); veri yoksa geçmiş plan işlenmiş sayılır
  const gercek = il ? Math.min(il.islenen, n) : null;
  const islenen = gercek ?? (durum === 'bitti' ? n : 0);
  const kalanVar = durum === 'bitti' && gercek !== null && gercek < n;
  const siradakiNo = Math.min(islenen + 1, n);
  const bugunSaat = il?.program.find((p) => p.gun === isoGun(bugun));
  const sonrakiSaat = il?.program.find((p) => p.gun > isoGun(bugun)) || il?.program[0];
  const [secNo, setSecNo] = useState<number | null>(null);
  const ders = plan.dersler.find((d) => d.no === (secNo ?? siradakiNo)) || plan.dersler[0];
  // Aşama 481: "Derse girmeden" işaretleri bu cihazda ders bazında saklanır (sayfa yenilenince kaybolmaz)
  const hazirAnahtar = hazirlikAnahtari(satir.id, ders?.no ?? 0);
  const [hazirIsaret, setHazirIsaret] = useState<string[]>(() => hazirlikOku(hazirAnahtar));
  useEffect(() => setHazirIsaret(hazirlikOku(hazirAnahtar)), [hazirAnahtar]);
  const hazirDegis = (h: string) =>
    setHazirIsaret((l) => {
      const y = l.includes(h) ? l.filter((x) => x !== h) : [...l, h];
      hazirlikYaz(hazirAnahtar, y);
      return y;
    });
  const siradaki = plan.dersler.find((d) => d.no === siradakiNo) || plan.dersler[0];
  const [derste, setDerste] = useState(!!ilkDerste);
  const dersteVar = useEverTrue(derste);
  const [bitti, setBitti] = useState(false);
  const [dokunulan, setDokunulan] = useState<string[]>([]);
  const bittiVar = useEverTrue(bitti);
  const [yz, setYz] = useState(false);
  const [paylas, setPaylas] = useState(false); // Aşama 484
  const paylasabilir = satir.kaynak === 'kisisel' || dataService.isKurumAdmin(); // Aşama 484: asıl denetim veritabanında
  const yzVar = useEverTrue(yz);
  const subeAd = subeler.find((s) => s.id === sube)?.ad || `${satir.sinif_duzeyi}. sınıf`;

  if (!ders) return <p className="text-sm text-muted">Bu planda ders bulunamadı.</p>;
  // geçen ders bu sınıfta: bu şubenin sıradaki dersten önceki son notu
  const gecen = notlar.filter((x) => x.class_id === sube && x.ders_no < siradakiNo).sort((a, b) => b.ders_no - a.ders_no)[0] || null;
  const dersNotu = notlar.find((x) => x.class_id === sube && x.ders_no === ders.no) || null;
  const dersEkleri = ekler.filter((e) => e.ders_no === ders.no);
  // göz kulak: bu şubede denemede kritik / takviye olanlar ve bu planın derslerinde zorlananlar (en çok 6)
  const gozKulak = (() => {
    const m = new Map<string, { id: string; ad: string; neden: string; puan: number }>();
    const ogrAd = new Map(dataService.getStudents().map((x) => [x.id, x.name]));
    for (const o of deneme?.ogrenciler || []) {
      if (o.classId !== sube || (o.seviye !== 'kritik' && o.seviye !== 'etut')) continue;
      m.set(o.id, { id: o.id, ad: ogrAd.get(o.id) || o.ad, neden: `${o.seviye === 'kritik' ? 'Kritik' : 'Takviye'} %${o.rate}`, puan: o.seviye === 'kritik' ? 2 : 1 });
    }
    const say = new Map<string, number>();
    for (const x of notlar) if (x.class_id === sube) for (const id of x.zorlananlar) say.set(id, (say.get(id) || 0) + 1);
    for (const [id, n] of say) {
      const v = m.get(id);
      if (v) {
        v.neden += ` · zorlandı ×${n}`;
        v.puan += n;
      } else m.set(id, { id, ad: ogrAd.get(id) || 'Öğrenci', neden: `Geçen derslerde zorlandı ×${n}`, puan: n });
    }
    return [...m.values()].sort((a, b) => b.puan - a.puan).slice(0, 6);
  })();
  const subeDeneme = deneme?.subeler[sube];
  const ekSil = async (id: string) => {
    try {
      await haftamEkSil(id);
      setTazele((x) => x + 1);
    } catch (e) {
      hataBildir('Not kaldırılamadı', e instanceof Error ? e.message : undefined);
    }
  };
  // Aşama 483: Ders bitince › Pekiştirme — Ödev formu ya da Oyunlar soru bankası bu dersin kazanımıyla açılır (bölüm kapalıysa düğme yok)
  const odevVar = dataService.canUseTab('homework') && dataService.canGiveHomework();
  const oyunVar = dataService.canUseTab('oyunlar');
  const pekistirmeCikti = plan.ciktilar.find((c) => c.kod === dersinCiktisi(plan, ders)) || plan.ciktilar[0];
  const pekistirmeKod = pekistirmeCikti?.kod || '';
  const odevVer = () => {
    if (!onNavigate) return;
    odevHazirla({
      classId: sube,
      subject: satir.ders,
      title: `${satir.ozet.kisa || ders.ad} · pekiştirme`.slice(0, 120),
      outcomes: pekistirmeCikti ? [`${pekistirmeCikti.kod ? pekistirmeCikti.kod + ' ' : ''}${pekistirmeCikti.ad}`.trim()] : [],
    });
    onNavigate('homework');
    setTimeout(() => setQuickFocus('action', 'homework-create', ''), 0);
  };
  const oyunla = () => {
    if (!onNavigate) return;
    oyunAraHazirla(pekistirmeKod || satir.ders);
    onNavigate('oyunlar');
  };
  const kilit = kilitSoru(ders);
  const yan = yanilgilar(ders);
  const oneriler = digerOneriler(ders);
  const kaynak = dersKaynaklari(plan, ders);
  const sayfalar = kitapSayfalari(ders);
  let adimNo = 1;
  const evreBas = ders.evreler.map((e) => {
    const b = adimNo;
    adimNo += e.adimlar.length;
    return b;
  });
  const tumSayfa = plan.genel.kullanilan_meb_sayfalari || plan.genel.kitapSayfa || '';
  const sirChip = kalanVar
    ? `${n - islenen} ders işlenmemiş görünüyor`
    : durum === 'bitti'
    ? 'Bu plan işlendi · tekrar için açık'
    : durum === 'sirada'
      ? `${haftaYazi(yilBas, satir.hafta_bas, satir.hafta_bit)} başlayınca`
      : bugunSaat
        ? `Bugün ${bugunSaat.sira}. saat${bugunSaat.bas ? ` · ${bugunSaat.bas}` : ''}`
        : sonrakiSaat
          ? `Sıradaki · ${GUN_KISA[sonrakiSaat.gun]} ${sonrakiSaat.sira}. saat`
          : 'Sıradaki ders';

  return (
    <div className="space-y-4" id="haftam-plan" style={dersRengi(satir.ders)}>
      {/* kapak */}
      <section className="flex flex-col lg:flex-row lg:items-end gap-3 justify-between">
        <div className="min-w-0 space-y-1.5">
          <button type="button" className="ui-link text-xs inline-flex items-center gap-1" onClick={onGeri}>
            <ArrowLeft className="w-3.5 h-3.5" />
            Planlarım
          </button>
          <div className="hf-ders-yazi text-xs font-bold uppercase tracking-wider">
            {haftaYazi(yilBas, satir.hafta_bas, satir.hafta_bit)} · {tarihAraligiYazi(satir.hafta_bas, satir.hafta_bit)} · {satir.ders} {satir.sinif_duzeyi}. sınıf
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg text-balance">{satir.ozet.kisa || satir.ders}</h1>
          <div className="flex flex-wrap gap-1.5">
            {plan.ciktilar
              .filter((c) => c.kod)
              .map((c) => (
                <span key={c.kod} className="ui-chip ui-chip-brand" title={c.ad}>
                  {c.kod}
                  {c.dersSayisi ? ` · ${c.dersSayisi} ders` : ''}
                </span>
              ))}
            {!plan.ciktilar.some((c) => c.kod) && <span className="ui-chip ui-chip-brand">{n} ders</span>}
            {tumSayfa && (
              <span className="ui-chip ui-chip-neutral">
                <BookOpen className="w-3 h-3" />
                MEB {tumSayfa}
              </span>
            )}
            <span className={cx('ui-chip', satir.kaynak === 'kisisel' ? 'ui-chip-info' : 'ui-chip-neutral')} title={satir.dosya_adi}>
              <FileText className="w-3 h-3" />
              {satir.kaynak === 'kisisel' ? 'Kendi planım' : `İdare · ${satir.yukleyen_ad || 'plan'}`}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {paylasabilir && (
            <button type="button" className={cx(BTN, 'ui-btn-secondary w-32')} onClick={() => setPaylas(true)}>
              <Eye className="w-3.5 h-3.5" />
              Öğrenciyle paylaş
            </button>
          )}
        {subeler.length > 1 && <Segmented size="sm" value={sube} onChange={setSecilen} items={subeler.map((s) => ({ value: s.id, label: s.ad }))} />}
        </div>
      </section>

      {/* sıradaki ders */}
      <Panel id="haftam-siradaki" className="overflow-hidden" padded={false}>
        <div className="grid lg:grid-cols-[1.25fr_1fr]">
          <div className="hf-ders-zemin p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={cx('ui-chip', kalanVar ? 'ui-chip-warning' : bugunSaat && durum === 'bu' ? 'ui-chip-brand' : 'ui-chip-neutral')}>
                <Clock className="w-3 h-3" />
                {sirChip}
              </span>
              {subeler.length > 0 && <span className="text-muted">{subeAd} · {islenen}/{n} işlendi</span>}
            </div>
            <div>
              <div className="ui-eyebrow">
                {durum === 'bitti' && !kalanVar ? 'Son ders' : 'Sıradaki ders'} · {siradaki.no} / {n}
              </div>
              <h2 className="text-xl font-bold tracking-tight text-fg mt-0.5">{siradaki.ad}</h2>
              {siradaki.hedef && (
                <p className="text-sm text-fg-2 mt-1 leading-relaxed line-clamp-3" title={siradaki.hedef}>
                  {siradaki.hedef}
                </p>
              )}
            </div>
            {gecen && gecen.kaldi !== 'tamam' && durum === 'bu' && (
              <Not ton="warning" Icon={AlertTriangle} ad={`Önce tamamlayın · Ders ${gecen.ders_no}`}>
                {KALDI_YAZI[gecen.kaldi]}. Derse geçmeden 3–5 dk onu bitirin.
              </Not>
            )}
            {gecen && (gecen.kilit_sonuc === 'yarisi' || gecen.kilit_sonuc === 'az') && durum === 'bu' && (
              <Not ton="warning" Icon={Target} ad={`Girişte 5 dk tekrar · Ders ${gecen.ders_no} kilit sorusu`}>
                {KILIT_YAZI[gecen.kilit_sonuc]}.{' '}
                {kilitSoru(plan.dersler.find((x) => x.no === gecen.ders_no) || ders)?.metin ? `Önce şunu tekrar sorun: “${kilitSoru(plan.dersler.find((x) => x.no === gecen.ders_no) || ders)?.metin}”` : 'Konuyu girişte 5 dk tekrar edin.'}
              </Not>
            )}
            {ilkSoru(siradaki) && <Kutu tur="sor">Sınıfa ilk soru: “{ilkSoru(siradaki)}”</Kutu>}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                className={cx(BTN, 'ui-btn-success w-28')}
                onClick={() => {
                  setSecNo(siradaki.no);
                  setDerste(true);
                }}
              >
                <Play className="w-3.5 h-3.5" />
                Derse başla
              </button>
            </div>
          </div>
          <div className="border-t lg:border-t-0 lg:border-l border-line bg-surface-2/40 p-4 sm:p-5 space-y-3">
            {gecen && (
              <div className="space-y-1">
                <div className="ui-eyebrow flex items-center gap-1.5">
                  <NotebookPen className="w-3.5 h-3.5" />
                  Geçen ders bu sınıfta · Ders {gecen.ders_no}
                </div>
                <p className="text-sm text-fg">
                  {KALDI_YAZI[gecen.kaldi]}
                  {gecen.notu ? `. ${gecen.notu}` : '.'}
                </p>
                {gecen.zorlananlar.length > 0 && <p className="text-2xs text-muted">{gecen.zorlananlar.length} öğrenci zorlandı</p>}
                {gecen.kilit_sonuc && <p className="text-2xs text-muted">Kilit soru: {KILIT_YAZI[gecen.kilit_sonuc].toLocaleLowerCase('tr-TR')}</p>}
              </div>
            )}
            {gozKulak.length > 0 && (
              <div className="space-y-1">
                <div className="ui-eyebrow flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5" />
                  Göz kulak ol
                </div>
                <ul className="text-sm space-y-0.5">
                  {gozKulak.slice(0, 4).map((g) => (
                    <li key={g.id} className="flex gap-2 min-w-0">
                      <span className="font-semibold text-fg shrink-0">{g.ad}</span>
                      <span className="text-muted truncate">{g.neden}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="space-y-1.5">
              <div className="ui-eyebrow flex items-center gap-1.5">
                <Backpack className="w-3.5 h-3.5" />
                Yanına al
              </div>
              <div className="flex flex-wrap gap-1">
                {siradaki.materyaller.slice(0, 8).map((m) => (
                  <span key={m} className="ui-chip ui-chip-neutral max-w-[14rem] truncate" title={m}>
                    {m}
                  </span>
                ))}
                {kitapSayfalari(siradaki).length > 0 && (
                  <span className="ui-chip ui-chip-neutral">
                    <BookOpen className="w-3 h-3" />
                    s. {sayfaYazi(kitapSayfalari(siradaki))}
                  </span>
                )}
                {!siradaki.materyaller.length && !kitapSayfalari(siradaki).length && <span className="text-xs text-muted">Planda materyal yazılmamış.</span>}
              </div>
            </div>
            {siradaki.oncesi.ogretmen && (
              <div className="space-y-1">
                <div className="ui-eyebrow flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Derse girmeden
                </div>
                <p className="text-sm text-fg-2 leading-relaxed line-clamp-4">{siradaki.oncesi.ogretmen}</p>
              </div>
            )}
          </div>
        </div>
      </Panel>

      {/* haftanın dersleri */}
      <Panel
        title={satir.hafta_bit > satir.hafta_bas && haftaYazi(yilBas, satir.hafta_bas, satir.hafta_bit).includes('–') ? 'Bu iki haftanın dersleri' : 'Bu haftanın dersleri'}
        icon={Route}
        actions={subeler.length ? <span className="text-xs text-muted tabular-nums">{subeAd}: {islenen}/{n} işlendi</span> : undefined}
      >
        <div className="-mx-1 overflow-x-auto pb-1">
          <ol className="flex gap-2 px-1 min-w-max">
            {plan.dersler.map((d, i) => {
              const bitti = d.no <= islenen;
              const yeniCikti = i > 0 && dersinCiktisi(plan, d) !== dersinCiktisi(plan, plan.dersler[i - 1]);
              return (
                <li key={d.no} className="flex items-stretch gap-2">
                  {yeniCikti && <span className="w-px bg-line-strong my-1" aria-hidden="true" />}
                  <button
                    type="button"
                    onClick={() => setSecNo(d.no)}
                    aria-pressed={d.no === ders.no}
                    className={cx(
                      'block w-40 rounded-xl border px-3 py-2 text-left transition-[transform,background-color,border-color] duration-200 active:scale-[.98] focus-visible:outline-2 focus-visible:outline-brand',
                      d.no === ders.no ? 'hf-ders-cerceve hf-ders-zemin' : 'border-line bg-surface hover:bg-surface-2'
                    )}
                  >
                    <div className="flex items-center justify-between text-2xs">
                      <span className="font-semibold text-muted">
                        Ders {d.no}
                        {dersinCiktisi(plan, d) ? ` · ${dersinCiktisi(plan, d).replace(/^[A-ZÇĞİÖŞÜ]+\./, '')}` : ''}
                      </span>
                      {bitti ? (
                        <Check className="w-3.5 h-3.5 text-success-fg" aria-label="İşlendi" />
                      ) : d.no === siradakiNo && durum === 'bu' ? (
                        <span className="hf-ders-yazi font-bold uppercase">sıradaki</span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-fg line-clamp-2 min-h-[2rem]" title={d.ad}>
                      {d.ad}
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </Panel>

      {/* seçili dersin rehberi */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] items-start" id="haftam-ders-rehberi">
        <Panel
          title={`Ders ${ders.no} · ${ders.ad}`}
          icon={ListChecks}
          className="border-t-[3px] border-t-[var(--hf-ders)]"
          description={`${dersinCiktisi(plan, ders) || satir.ders} · ${dersSuresi(ders)} dk · ${adimNo - 1} adım`}
          actions={
            <button type="button" className={cx(BTN, 'ui-btn-success w-28')} onClick={() => setDerste(true)}>
              <Play className="w-3.5 h-3.5" />
              Derste aç
            </button>
          }
        >
          <div className="space-y-5">
            <div className="flex h-2 rounded-full overflow-hidden gap-0.5" aria-label="Dersin bölümleri">
              {ders.evreler.map((e, i) => (
                <span key={i} title={`${e.ad} ${e.bas ?? ''}–${e.bit ?? ''} dk`} className={cx('opacity-90', ['hf-evre-0', 'hf-evre-1', 'hf-evre-2'][i % 3])} style={{ flex: Math.max(1, (e.bit ?? 0) - (e.bas ?? 0)) }} />
              ))}
            </div>
            {ders.hedef && (
              <p className="text-sm text-fg-2 leading-relaxed">
                <span className="font-semibold text-fg">Hedef: </span>
                {ders.hedef}
              </p>
            )}
            {subeDeneme && subeDeneme.ort != null && (
              <Not ton={subeOnerisi(subeDeneme.ort, ders).ton} Icon={UsersRound} ad={`${subeAd} için: ${subeOnerisi(subeDeneme.ort, ders).baslik}`} ek={`ilgili kazanımlar %${subeDeneme.ort}`}>
                {subeOnerisi(subeDeneme.ort, ders).metin}
              </Not>
            )}
            {ders.evreler.map((e, i) => (
              <EvreBlok key={i} e={e} i={i} ders={ders} basNo={evreBas[i]} />
            ))}
            {!ders.evreler.length && <p className="text-sm text-muted">Bu derste dakika dakika akış yazılmamış.</p>}
            {ders.diger.length > 0 && (
              <details className="text-xs text-muted">
                <summary className="cursor-pointer">Planda ayrıca ({ders.diger.length})</summary>
                <ul className="mt-1 space-y-1">
                  {ders.diger.map((x, k) => (
                    <li key={k}>
                      {x.etiket ? <b>{x.etiket}: </b> : null}
                      {x.metin}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </Panel>

        <div className="space-y-4 xl:sticky xl:top-20">
          {(hazirlik(ders).length > 0 || ders.materyaller.length > 0) && (
            <Panel title="Derse girmeden" icon={Backpack} tone="info" className="border-t-[3px] border-t-info">
              <ul className="space-y-1.5">
                {hazirlik(ders).map((h) => (
                  <li key={h}>
                    <label className="flex gap-2 text-sm text-fg-2 leading-snug cursor-pointer">
                      <input type="checkbox" className="mt-0.5 accent-[var(--color-brand)]" checked={hazirIsaret.includes(h)} onChange={() => hazirDegis(h)} />
                      {h}
                    </label>
                  </li>
                ))}
              </ul>
              {ders.materyaller.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {ders.materyaller.map((m) => (
                    <span key={m} className="ui-chip ui-chip-neutral max-w-full truncate" title={m}>
                      {m}
                    </span>
                  ))}
                </div>
              )}
              {sayfalar.length > 0 && <p className="mt-2 text-xs text-muted">Ders kitabı: s. {sayfaYazi(sayfalar)}</p>}
            </Panel>
          )}

          {kilit && (
            <Panel title="Kilit soru" icon={Target} tone="danger" description="Ders bitmeden herkes cevaplayabilmeli" className="hf-kilit">
              <p className="hf-kilit-yazi text-base font-semibold leading-relaxed">“{kilit.metin}”</p>
              {kilit.cevap && <p className="mt-1 text-sm text-success-fg">Beklenen cevap: {kilit.cevap}</p>}
              <p className="mt-1.5 text-2xs text-muted">{kilit.kaynak === 'cikis' ? 'Çıkış kartından. ' : ''}Yarısı ya da azı doğruysa sonraki dersin girişinde 5 dk tekrar edin; sonucu “Ders bitti”de işaretleyin.</p>
            </Panel>
          )}

          {(yan.length > 0 || oneriler.length > 0 || subeler.length > 0) && (
            <Panel
              title="Öğretmene öneriler"
              icon={Lightbulb}
              tone="warning"
              className="border-t-[3px] border-t-warning"
              actions={
                subeler.length > 0 ? (
                  <button type="button" className={cx(BTN, 'ui-btn-secondary w-24')} onClick={() => setYz(true)}>
                    <Sparkles className="w-3.5 h-3.5 text-brand" />
                    Ek öneri
                  </button>
                ) : undefined
              }
            >
              {!yan.length && !oneriler.length && <p className="text-xs text-muted">Planda bu derse öneri yazılmamış. “Ek öneri” ile soru, etkinlik ya da deney önerisi alabilirsiniz.</p>}
              <ul className="space-y-2">
                {yan.map((y) => (
                  <li key={y}>
                    <Not ton="danger" Icon={AlertTriangle} ad="Yanılgı · bul, çürüt, doğrusunu yazdır">
                      {y}
                    </Not>
                  </li>
                ))}
                {oneriler.map((o, k) => (
                  <li key={k} className="grid grid-cols-[5.5rem_1fr] gap-2 text-sm">
                    <span className="text-xs font-semibold text-muted pt-0.5 truncate" title={o.tur}>
                      {o.tur}
                    </span>
                    <span className="text-fg-2 leading-snug">{o.metin}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {dersEkleri.length > 0 && (
            <Panel title="Kendi notlarım" icon={NotebookPen} tone="brand" className="border-t-[3px] border-t-brand" description="Yalnız siz görürsünüz">
              <ul className="space-y-2">
                {dersEkleri.map((e) => (
                  <li key={e.id} className="flex gap-2 text-sm">
                    <span className="min-w-0 flex-1">
                      {e.baslik && <span className="block text-xs font-semibold text-fg">{e.baslik}</span>}
                      <span className="block text-fg-2 leading-snug">{e.metin}</span>
                      {e.cevap && <span className="block text-xs text-success-fg mt-0.5">Beklenen: {e.cevap}</span>}
                    </span>
                    <button type="button" className="ui-btn-mini ui-btn-mini-danger shrink-0" aria-label="Notu kaldır" title="Kaldır" onClick={() => void ekSil(e.id)}>
                      <Trash2 />
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {kaynak.length > 0 && (
            <Panel title="Soru çözümü ve kaynaklar" icon={FileQuestion} tone="info" className="border-t-[3px] border-t-info">
              <ul className="divide-y divide-line">
                {kaynak.map((k) => {
                  const I = KAYNAK_IKON[k.tur];
                  return (
                    <li key={k.url}>
                      <a href={k.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 py-1.5 text-sm text-fg hover:text-brand-fg transition-colors">
                        <I className="w-4 h-4 text-muted shrink-0" />
                        <span className="min-w-0 truncate" title={k.aciklama}>
                          {k.ad}
                          <span className="text-xs text-muted"> · {KAYNAK_AD[k.tur]}</span>
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 text-subtle ml-auto shrink-0" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          {/* Aşama 494: MEB etkinlik setine yalnız bağlantı (içerik sisteme alınmaz; kapsam ve lisansı MEB sayfasından kontrol edin) */}
          <p className="text-2xs text-muted">
            Ek etkinlik için:{' '}
            <a className="ui-link" href="https://www.meb.gov.tr/turkiye-yuzyili-maarif-modeline-uygun-ogrenme-etkinlikleri-seti-yayimlandi/haber/39803/tr" target="_blank" rel="noopener noreferrer">
              MEB Öğrenme Etkinlikleri Seti
            </a>
          </p>

          {(ders.sonrasi.ogretmen || ders.olcme || subeler.length > 0) && (
            <Panel title="Ders bitince" icon={ClipboardCheck} tone="success" className="border-t-[3px] border-t-success">
              {ders.olcme && (
                <p className="text-sm text-fg-2 leading-relaxed">
                  <span className="font-semibold text-fg">Ölçme: </span>
                  {ders.olcme}
                </p>
              )}
              {ders.sonrasi.ogretmen && <p className="text-sm text-fg-2 leading-relaxed mt-1.5">{ders.sonrasi.ogretmen}</p>}
              {subeler.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button type="button" className={cx(BTN, 'ui-btn-secondary w-32')} onClick={() => setBitti(true)}>
                    <NotebookPen className="w-3.5 h-3.5" />
                    {dersNotu ? 'Notu düzenle' : 'Ders sonu notu'}
                  </button>
                  {dersNotu && <span className="text-2xs text-muted">{subeAd}: {KALDI_YAZI[dersNotu.kaldi].toLocaleLowerCase('tr-TR')}</span>}
                </div>
              )}
              {subeler.length > 0 && onNavigate && (odevVar || oyunVar) && (
                <div className="mt-3 pt-3 border-t border-line">
                  <div className="ui-eyebrow">Pekiştirme · {pekistirmeKod || satir.ders}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {odevVar && (
                      <button type="button" className={cx(BTN, 'ui-btn-secondary w-28')} onClick={odevVer} title={`${subeAd} için ödev formu, kazanım seçili gelir`}>
                        <BookOpen className="w-3.5 h-3.5" />
                        Ödev ver
                      </button>
                    )}
                    {oyunVar && (
                      <button type="button" className={cx(BTN, 'ui-btn-secondary w-32')} onClick={oyunla} title="Soru bankası bu kazanımla süzülür">
                        <Gamepad2 className="w-3.5 h-3.5" />
                        Oyunla pekiştir
                      </button>
                    )}
                  </div>
                </div>
              )}
            </Panel>
          )}
        </div>
      </div>

      {deneme && deneme.kapsam !== 'yok' && subeler.length > 0 && <SubeDikkat sonuc={deneme} subeler={subeler} secili={sube} ders={ders} onSec={setSecilen} />}
      {etutAcik && subeler.length > 0 && (
        <RehberligeOner satir={satir} subeler={subeler} sonuc={deneme} notlar={notlar} onerilerim={onerilerim} onNavigate={onNavigate} onGonderildi={() => setTazele((x) => x + 1)} />
      )}

      {dersteVar && derste && (
        <Derste
          ders={ders}
          sube={subeler.length ? subeAd : `${satir.sinif_duzeyi}. sınıf`}
          onClose={() => setDerste(false)}
          gozKulak={gozKulak}
          kayitAnahtar={`${satir.id}.${sube || 'x'}.${ders.no}`}
          subeId={sube || undefined}
          dersBas={ders.no === siradakiNo && durum === 'bu' ? bugunSaat?.bas : null}
          onBitti={
            subeler.length
              ? (d) => {
                  setDokunulan(d);
                  setDerste(false);
                  setBitti(true);
                }
              : undefined
          }
        />
      )}
      {bittiVar && bitti && sube && (
        <DersBitti planId={satir.id} ders={ders} sube={{ id: sube, ad: subeAd }} mevcut={dersNotu} dokunulan={dokunulan} onClose={() => { setBitti(false); setDokunulan([]); }} onKaydedildi={() => setTazele((x) => x + 1)} />
      )}
      {paylas && <OgrenciPaylasim planId={satir.id} plan={plan} onClose={() => setPaylas(false)} />}
      {yzVar && yz && <YzOneri satir={satir} plan={plan} ders={ders} onClose={() => setYz(false)} onEklendi={() => setTazele((x) => x + 1)} />}
    </div>
  );
};

export default PlanRehberi;
