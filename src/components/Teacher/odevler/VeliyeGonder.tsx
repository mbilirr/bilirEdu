// Aşama 624: Ödev Kontrol › "Veliye gönder" — seçilen sonuçlara (Yapmadı, Eksik, Getirmedi…) sahip öğrencilerin velilerine
// (istenirse öğrencinin kendisine) SMS / e-posta. Sağdan açılan panel (ortak Modal, yan). Gönderimi sunucu yapar
// (api/mail.js 'odev-sonuc-veli'): yetki, tek seferlik gönderim, SMS'te öğrenci adı yok kuralı orada.
import { useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import type { ClassGroup, Homework, HomeworkCheckStatus, HomeworkSubmission, Student } from '../../../types';
import { Modal } from '../../ui/kit';
import { callMail } from '../../../lib/mailApi';
import { bildir } from '../../../lib/bildirim';
import { ODEV_DURUM, ODEV_DURUM_SIRASI, kayitliSonuc, odevOgrencileri, odevSinifIdleri, smsOnizleme, smsParcaTahmini, teslimAnahtari, veliAdaylari } from '../../../lib/odevDurum';

const VARSAYILAN: HomeworkCheckStatus[] = ['yapmadi', 'eksik', 'getirmedi'];
// Aşama 719 (B4-05): sunucu bir istekte en çok 400 öğrenci alır (api/mail.js ANNOUNCE_MAX_STUDENTS); fazlası parça parça gider
const PARCA = 400;
type SmsSonuc = { available?: boolean; live?: boolean; sent?: number; dry?: number; skipped?: number; failed?: number; limited?: number; error?: string };
const SAYILAR = ['sent', 'skipped', 'failed', 'noContact', 'oncedenGiden', 'sonucsuz'] as const;

export function VeliyeGonder({
  hws,
  students,
  classes,
  teslimler,
  onClose,
  onGonderildi,
}: {
  hws: Homework[];
  students: Student[];
  classes: ClassGroup[];
  teslimler: Map<string, HomeworkSubmission>;
  onClose: () => void;
  onGonderildi: () => void;
}) {
  const tumSiniflar = useMemo(() => {
    const ids = new Set<string>();
    hws.forEach((h) => odevSinifIdleri(h, students).forEach((c) => ids.add(c)));
    return classes.filter((c) => ids.has(c.id));
  }, [hws, students, classes]);
  const [durumlar, setDurumlar] = useState<Set<HomeworkCheckStatus>>(() => new Set(VARSAYILAN));
  const [siniflar, setSiniflar] = useState<Set<string>>(() => new Set(tumSiniflar.map((c) => c.id)));
  const [sms, setSms] = useState(true);
  const [eposta, setEposta] = useState(true);
  const [veli, setVeli] = useState(true);
  const [ogrenci, setOgrenci] = useState(false);
  const [birlestir, setBirlestir] = useState(true);
  const [cikan, setCikan] = useState<Set<string>>(() => new Set());
  const [goster, setGoster] = useState<'hepsi' | 'secilmeyen'>('hepsi');
  const [gonderiyor, setGonderiyor] = useState(false);
  const [onayBekliyor, setOnayBekliyor] = useState(false); // Aşama 714 (B4-01): geri alınamaz gönderim öncesi özet onayı

  // Her sonucun kaç öğrencide olduğu (seçili sınıflarda; çipte yazar)
  const durumSayisi = useMemo(() => {
    const t: Record<string, Set<string>> = {};
    for (const hw of hws)
      for (const s of odevOgrencileri(hw, students, classes)) {
        if (!siniflar.has(s.classId)) continue;
        const d = kayitliSonuc(teslimler.get(teslimAnahtari(hw.id, s.id)));
        if (d) (t[d] = t[d] || new Set()).add(s.id);
      }
    return t;
  }, [hws, students, classes, teslimler, siniflar]);
  const adaylar = useMemo(() => veliAdaylari(hws, students, classes, teslimler, durumlar, siniflar), [hws, students, classes, teslimler, durumlar, siniflar]);
  const secili = adaylar.filter((a) => !cikan.has(a.ogrenci.id));
  const isaretsiz = useMemo(() => {
    let n = 0;
    for (const hw of hws) for (const s of odevOgrencileri(hw, students, classes)) if (siniflar.has(s.classId) && !kayitliSonuc(teslimler.get(teslimAnahtari(hw.id, s.id)))) n++;
    return n;
  }, [hws, students, classes, teslimler, siniflar]);
  // Veli bilgisi bu hesapta görünüyorsa telefonu / e-postası olmayanlar önceden söylenir (kesin sayı gönderimden sonra)
  const veliBilgisiVar = secili.some((a) => Array.isArray(a.ogrenci.parents));
  const telefonsuz = veliBilgisiVar ? secili.filter((a) => !(a.ogrenci.parents || []).some((p) => (p.phone || '').trim())).length : 0;
  const epostasiz = veliBilgisiVar ? secili.filter((a) => !(a.ogrenci.parents || []).some((p) => (p.email || '').trim())).length : 0;
  const ornek = secili[0] || adaylar[0];
  const onizleme = ornek ? smsOnizleme(ornek.sonuclar, !veli && ogrenci, birlestir) : [];
  const gorunen = goster === 'secilmeyen' ? adaylar.filter((a) => cikan.has(a.ogrenci.id)) : adaylar;
  const sinifAdi = useMemo(() => new Map(classes.map((c) => [c.id, c.name] as const)), [classes]);

  const degistir = <T,>(set: Set<T>, v: T) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };
  const gonderilebilir = secili.length > 0 && (sms || eposta) && (veli || ogrenci) && !gonderiyor;
  // Aşama 714 (B4-01): onay özetindeki sayılar (mesaj = öğrenci başına SMS metni; birleşik seçiliyse ödevler tek metinde)
  const mesajSayisi = useMemo(
    () => secili.reduce((t, a) => t + smsOnizleme(a.sonuclar, !veli && ogrenci, birlestir).length, 0),
    [secili, veli, ogrenci, birlestir],
  );
  const kime = [veli && 'velisine', ogrenci && 'kendisine'].filter(Boolean).join(' ve ');
  const ozet = [
    sms && `${mesajSayisi} SMS metni`,
    eposta && `${secili.length} öğrenci için e-posta`,
  ].filter(Boolean).join(', ');

  const gonder = async () => {
    if (!gonderilebilir) return;
    if (!onayBekliyor) {
      setOnayBekliyor(true);
      return;
    }
    setOnayBekliyor(false);
    setGonderiyor(true);
    try {
      // Aşama 719 (B4-05): 400'lük parçalar sırayla gider, sonuçlar toplanır; bir parça hata verirse kalanlar gönderilmez
      const ids = secili.map((a) => a.ogrenci.id);
      const baslangic = Date.now(); // Aşama 714: aynı gönderimin sonraki e-posta turları kendi kaydını 'önceden gitti' saymaz
      const r: Record<string, any> = { ok: true };
      let s = null as SmsSonuc | null;
      let gidenParca = 0;
      for (let i = 0; i < ids.length; i += PARCA) {
        const p = await callMail('odev-sonuc-veli', {
          homeworkIds: hws.map((h) => h.id),
          durumlar: Array.from(durumlar),
          studentIds: ids.slice(i, i + PARCA),
          channels: { sms, email: eposta },
          audience: { parents: veli, students: ogrenci },
          birlestir,
          baslangic,
        });
        if (!p.ok) {
          const kalan = ids.length - i;
          bildir({
            tur: 'hata',
            baslik: gidenParca ? 'Gönderim yarıda kaldı' : 'Gönderilemedi',
            ayrinti: `${p.error || 'Bilinmeyen hata'}${gidenParca ? ` · ${i} öğrenciye gönderildi, ${kalan} öğrenci kaldı (yeniden gönderince gidenler tekrar gitmez)` : ''}`,
          });
          if (gidenParca) onGonderildi();
          return;
        }
        gidenParca++;
        const pa = p as Record<string, any>;
        for (const k of SAYILAR) r[k] = (r[k] || 0) + (Number(pa[k]) || 0);
        if (pa.notConfigured) r.notConfigured = true;
        const ps = pa.sms as SmsSonuc | null;
        if (ps) {
          const t: SmsSonuc | null = s;
          if (!t) s = { ...ps };
          else if (ps.available === false) s = { ...t, available: false, error: ps.error };
          else for (const k of ['sent', 'dry', 'skipped', 'failed', 'limited'] as const) t[k] = (t[k] || 0) + (ps[k] || 0);
        }
      }
      const parca: string[] = [];
      if (sms && s) {
        if (s.available === false) parca.push(`SMS gitmedi: ${s.error || 'SMS ayarı yok'}`);
        else {
          if (s.sent) parca.push(`${s.sent} SMS gönderildi`);
          if (s.dry) parca.push(`${s.dry} SMS deneme kipinde (gitmedi)`);
          if (s.skipped) parca.push(`${s.skipped} SMS daha önce gönderilmişti`);
          if (s.failed) parca.push(`${s.failed} SMS gönderilemedi`);
          if (s.limited) parca.push(`${s.limited} SMS günlük sınıra takıldı`);
        }
      }
      if (eposta) {
        if (r.sent) parca.push(`${r.sent} e-posta gönderildi`);
        if (r.skipped) parca.push(`${r.skipped} e-posta daha önce gönderilmişti`);
        if (r.failed) parca.push(`${r.failed} e-posta gönderilemedi`);
        if (r.notConfigured) parca.push('e-posta hesabı ayarlı değil');
      }
      if (r.noContact) parca.push(`${r.noContact} öğrencinin iletişim bilgisi yok`);
      if (r.oncedenGiden) parca.push(`${r.oncedenGiden} sonuç daha önce gönderilmişti, tekrar yazılmadı`); // Aşama 714 (B4-02)
      // Aşama 719 (B4-06): ekranda seçilip sunucuda seçili sonucu bulunmayan öğrenci sessizce düşmez
      if (r.sonucsuz) parca.push(`${r.sonucsuz} öğrencinin seçili sonucu kayıtta bulunamadı (işaret değişmiş olabilir; listeyi yenileyin)`);
      const sorun = !!(s && (s.failed || s.available === false)) || !!r.failed || !!r.notConfigured;
      // Aşama 719 (B4-08): yalnız deneme kipinde SMS varsa ve gerçek gönderim yoksa başlık bunu söyler
      const yalnizDeneme = !sorun && !!s && !!s.dry && !s.sent && !r.sent;
      const baslik = sorun ? 'Gönderimde sorun var' : yalnizDeneme ? 'Deneme kipinde, SMS gitmedi' : 'Ödev sonucu gönderildi';
      bildir({ tur: sorun ? 'hata' : yalnizDeneme ? 'bilgi' : 'basari', baslik, ayrinti: parca.join(' · ') || 'Gönderilecek kimse bulunamadı.' });
      onGonderildi();
      if (!sorun) onClose();
    } finally {
      setGonderiyor(false);
    }
  };

  return (
    <Modal
      open
      yan
      onClose={() => !gonderiyor && onClose()}
      kapatma={!gonderiyor}
      title="Sonucu veliye gönder"
      description={hws.length === 1 ? `${hws[0].subject} · ${hws[0].title}` : `${hws.length} ödev seçildi`}
      footer={
        <>
          {onayBekliyor ? (
            <>
              <span className="mr-auto self-center text-xs font-semibold text-fg" id="veliye-gonder-onay" role="status">
                {secili.length} öğrencinin {kime}: {ozet}. Geri alınamaz, gönderilsin mi?
              </span>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8" onClick={() => setOnayBekliyor(false)}>
                Vazgeç
              </button>
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" onClick={gonder} disabled={!gonderilebilir} id="veliye-gonder-evet">
                <Send className="w-3.5 h-3.5" />
                Evet, gönder
              </button>
            </>
          ) : (
            <>
              <span className="mr-auto self-center text-xs text-muted">Giden SMS geri alınamaz.</span>
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-32" onClick={gonder} disabled={!gonderilebilir} aria-busy={gonderiyor}>
                <Send className="w-3.5 h-3.5" />
                {gonderiyor ? 'Gönderiliyor…' : 'Gönder'}
              </button>
            </>
          )}
        </>
      }
    >
      <div className="space-y-5 text-sm" id="veliye-gonder" onChangeCapture={() => setOnayBekliyor(false)} onClickCapture={(e) => { if ((e.target as HTMLElement).closest('button,input')) setOnayBekliyor(false); }}>{/* Aşama 714: seçim değişince onay yeniden istenir */}
        <section>
          <p className="ui-eyebrow mb-2">Hangi sonuçlar</p>
          <div className="flex flex-wrap gap-1.5">
            {ODEV_DURUM_SIRASI.map((d) => (
              <button key={d} type="button" aria-pressed={durumlar.has(d)} className="ui-secim dokunma-44" onClick={() => setDurumlar((x) => degistir(x, d))}>
                {ODEV_DURUM[d].ad}
                <span className="tabular-nums opacity-80">{durumSayisi[d]?.size || 0}</span>
              </button>
            ))}
          </div>
        </section>
        {tumSiniflar.length > 1 && (
          <section>
            <p className="ui-eyebrow mb-2">Sınıflar</p>
            <div className="flex flex-wrap gap-1.5">
              {tumSiniflar.map((c) => (
                <button key={c.id} type="button" aria-pressed={siniflar.has(c.id)} className="ui-secim dokunma-44" onClick={() => setSiniflar((x) => degistir(x, c.id))}>
                  {c.name}
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="grid grid-cols-2 gap-4">
          <section>
            <p className="ui-eyebrow mb-2">Gönderim yolu</p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={sms} className="ui-secim dokunma-44" onClick={() => setSms((v) => !v)}>SMS</button>
              <button type="button" aria-pressed={eposta} className="ui-secim dokunma-44" onClick={() => setEposta((v) => !v)}>E-posta</button>
            </div>
          </section>
          <section>
            <p className="ui-eyebrow mb-2">Alıcı</p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={veli} className="ui-secim dokunma-44" onClick={() => setVeli((v) => !v)}>Veli</button>
              <button type="button" aria-pressed={ogrenci} className="ui-secim dokunma-44" onClick={() => setOgrenci((v) => !v)}>Öğrenci</button>
            </div>
          </section>
        </div>
        {hws.length > 1 && (
          <section>
            <p className="ui-eyebrow mb-2">Birden çok ödev</p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Mesaj biçimi">
              <button type="button" role="radio" aria-checked={birlestir} className="ui-secim dokunma-44" onClick={() => setBirlestir(true)}>Tek mesajda birleştir</button>
              <button type="button" role="radio" aria-checked={!birlestir} className="ui-secim dokunma-44" onClick={() => setBirlestir(false)}>Her ödev ayrı</button>
            </div>
          </section>
        )}

        <section>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <p className="ui-eyebrow">
              Kişiler · seçili <b className="text-fg tabular-nums">{secili.length}</b>
            </p>
            {cikan.size > 0 && (
              <div className="flex gap-1">
                <button type="button" aria-pressed={goster === 'hepsi'} className="ui-secim dokunma-44" onClick={() => setGoster('hepsi')}>Hepsi</button>
                <button type="button" aria-pressed={goster === 'secilmeyen'} className="ui-secim dokunma-44" onClick={() => setGoster('secilmeyen')}>Seçilmeyen</button>
              </div>
            )}
          </div>
          {adaylar.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted">Seçilen sonuçta öğrenci yok.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line max-h-72 overflow-y-auto">
              {gorunen.map((a) => {
                const isaretli = !cikan.has(a.ogrenci.id);
                return (
                  <li key={a.ogrenci.id}>
                    <label className="flex items-center gap-2.5 py-2 cursor-pointer dokunma-44">
                      <input type="checkbox" className="w-4 h-4 accent-(--color-brand) dokunma-44-kutu" checked={isaretli} onChange={() => setCikan((x) => degistir(x, a.ogrenci.id))} />
                      <span className="min-w-0 flex-1 truncate font-medium text-fg">
                        {a.ogrenci.name} <span className="text-xs text-subtle">{sinifAdi.get(a.ogrenci.classId) || ''}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted" title={a.sonuclar.map((x) => `${x.hw.subject}: ${ODEV_DURUM[x.durum].ad}`).join(', ')}>
                        {a.sonuclar.length === 1 ? ODEV_DURUM[a.sonuclar[0].durum].ad : `${a.sonuclar.length} ödev`}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-1.5 text-xs text-muted">Sonuca uyan öğrenciler işaretli gelir; istemediğinizin işaretini kaldırın.</p>
        </section>

        {(isaretsiz > 0 || telefonsuz > 0 || epostasiz > 0) && (
          <p className="rounded-xl bg-warning-soft text-warning-fg px-3 py-2 text-xs">
            {[
              isaretsiz > 0 && `${isaretsiz} öğrenci henüz işaretlenmedi`,
              sms && veli && telefonsuz > 0 && `${telefonsuz} öğrencinin velisinde telefon yok`,
              eposta && veli && epostasiz > 0 && `${epostasiz} öğrencinin velisinde e-posta yok`,
            ]
              .filter(Boolean)
              .join(' · ')}
            .
          </p>
        )}

        {sms && onizleme.length > 0 && (
          <section>
            <p className="ui-eyebrow mb-2">SMS önizleme (öğrenci adı yok)</p>
            {onizleme.map((t, i) => {
              const pt = smsParcaTahmini(t); // Aşama 719 (B4-04)
              return (
                <div key={i} className="mb-1.5">
                  <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-fg-2">{t}</p>
                  <p className="mt-0.5 text-xs text-muted tabular-nums" data-sms-parca={pt.parca}>
                    {pt.karakter} karakter · en çok {pt.parca} SMS{pt.turkce ? ' (Türkçe harf var)' : ''}
                  </p>
                </div>
              );
            })}
            <p className="text-xs text-muted">Her veliye kendi öğrencisinin sonucu yazılır. E-postada öğrenci adı ve ödev başlığı da yer alır. Aynı sonuç aynı veliye bir kez gider.</p>
          </section>
        )}
      </div>
    </Modal>
  );
}
export default VeliyeGonder;
