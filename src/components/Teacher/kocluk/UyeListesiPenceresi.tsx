// ============================================================================
// Aşama 525: Koçluk grup sayfası › "Öğrenciler" penceresi. Grubun bütün üyeleri tek listede (arama + düzey süzgeci);
// grubu düzenleyebilen (koç ya da kurum yöneticisi, açık grupta) tek tek ya da toptan gruptan çıkarır, buradan üye ekler.
// Çıkarma var olan kocluk_uye_cikar ile yapılır (SQL yok): öğrencinin deneme sonuçları ve kendi kayıtları silinmez.
// ============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, UserMinus, UserPlus, Users } from 'lucide-react';
import { Modal, Segmented, cx } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { appConfirm } from '../../../lib/appDialog';
import { basariBildir, hataBildir } from '../../../lib/bildirim';
import { koclukUyeCikar, koclukUyeListesi } from '../../../services/koclukService';
import { kisaTarih, type KoclukUye } from '../../../lib/kocluk';
import { classBtnCls, classCtrlCls } from '../ogrenciler/ortak';

const kucuk = (s: string) => s.toLocaleLowerCase('tr-TR');

/** Arama: ad, okul no ya da sınıf (Türkçe küçük harf) */
export function uyeUyar(u: KoclukUye, q: string): boolean {
  const t = kucuk(q.trim());
  if (!t) return true;
  return [u.ad, u.no || '', u.sinif || ''].some((x) => kucuk(x).includes(t));
}

export const UyeListesiPenceresi: React.FC<{
  acik: boolean;
  grupId: string;
  grupAd: string;
  /** grubu düzenleyebilir ve grup açık: çıkarma + ekleme */
  yazar: boolean;
  onKapat: () => void;
  onEkle: () => void;
  onDegisti: () => void;
}> = ({ acik, grupId, grupAd, yazar, onKapat, onEkle, onDegisti }) => {
  const [liste, setListe] = useState<KoclukUye[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [duzey, setDuzey] = useState('all');
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const [cikiyor, setCikiyor] = useState(false);
  const istek = useRef(0);

  const oku = useCallback(async () => {
    const no = ++istek.current;
    setHata(null);
    try {
      const v = await koclukUyeListesi(grupId);
      if (no !== istek.current) return;
      setListe([...v].sort((a, b) => (a.sinif || '').localeCompare(b.sinif || '', 'tr', { numeric: true }) || a.ad.localeCompare(b.ad, 'tr')));
      setSecili((o) => new Set([...o].filter((id) => v.some((u) => u.id === id))));
    } catch (e: any) {
      if (no === istek.current) setHata(e?.message || 'Öğrenciler okunamadı.');
    }
  }, [grupId]);

  useEffect(() => {
    if (!acik) return;
    setQ('');
    setDuzey('all');
    setSecili(new Set());
    setListe(null);
    void oku();
  }, [acik, oku]);

  const duzeyler = useMemo(() => [...new Set((liste || []).map((u) => u.duzey).filter((d): d is number => d != null))].sort((a, b) => a - b), [liste]);
  const gorunen = useMemo(
    () => (liste || []).filter((u) => (duzey === 'all' || String(u.duzey) === duzey) && uyeUyar(u, q)),
    [liste, duzey, q],
  );
  const hepsiSecili = gorunen.length > 0 && gorunen.every((u) => secili.has(u.id));

  const sec = (id: string) =>
    setSecili((o) => {
      const y = new Set(o);
      if (y.has(id)) y.delete(id);
      else y.add(id);
      return y;
    });
  const hepsiniSec = () =>
    setSecili((o) => {
      const y = new Set(o);
      if (hepsiSecili) gorunen.forEach((u) => y.delete(u.id));
      else gorunen.forEach((u) => y.add(u.id));
      return y;
    });

  const cikar = async (idler: string[]) => {
    if (!idler.length || cikiyor || !liste) return;
    const adlar = liste.filter((u) => idler.includes(u.id)).map((u) => u.ad);
    const tamam = await appConfirm({
      title: idler.length === 1 ? 'Gruptan çıkarılsın mı?' : `${idler.length} öğrenci gruptan çıkarılsın mı?`,
      message: `${idler.length === 1 ? adlar[0] : adlar.slice(0, 3).join(', ') + (adlar.length > 3 ? ` ve ${adlar.length - 3} öğrenci daha` : '')} gruptan çıkarılır; geçmiş deneme sonuçları ve öğrencinin kendi kayıtları silinmez.`,
      confirmText: 'Çıkar',
      danger: true,
    });
    if (!tamam) return;
    setCikiyor(true);
    let olan = 0;
    let ilkHata = '';
    for (const id of idler) {
      try {
        await koclukUyeCikar(grupId, id);
        olan += 1;
      } catch (e: any) {
        if (!ilkHata) ilkHata = e?.message || 'Öğrenci çıkarılamadı.';
      }
    }
    setCikiyor(false);
    if (olan) basariBildir(olan === 1 ? 'Öğrenci gruptan çıkarıldı' : `${olan} öğrenci gruptan çıkarıldı`);
    if (olan < idler.length) hataBildir(`${idler.length - olan} öğrenci çıkarılamadı`, ilkHata);
    setSecili(new Set());
    await oku();
    if (olan) onDegisti();
  };

  const sayi = liste?.length ?? 0;
  return (
    <Modal
      open={acik}
      onClose={() => !cikiyor && onKapat()}
      size="md"
      icon={Users}
      tone="brand"
      title="Grubun öğrencileri"
      description={liste ? `${grupAd} · ${sayi} öğrenci` : grupAd}
      footer={
        <>
          <span className="mr-auto text-xs text-muted tabular-nums">{yazar && secili.size ? `${secili.size} seçili` : `${gorunen.length} / ${sayi} öğrenci`}</span>
          {yazar && (
            <button type="button" id="kocluk-uyeler-ekle" onClick={onEkle} disabled={cikiyor} className={classBtnCls('ui-btn-secondary')}>
              <UserPlus className="w-3.5 h-3.5" aria-hidden /> Üye ekle
            </button>
          )}
          {yazar ? (
            <button type="button" id="kocluk-uyeler-cikar" onClick={() => void cikar([...secili])} disabled={!secili.size || cikiyor} className={classBtnCls('ui-btn-danger')}>
              <UserMinus className="w-3.5 h-3.5" aria-hidden /> {cikiyor ? 'Çıkarılıyor' : 'Çıkar'}
            </button>
          ) : (
            <button type="button" onClick={onKapat} className={classBtnCls('ui-btn-secondary')}>
              Kapat
            </button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-subtle" aria-hidden />
          <input id="kocluk-uyeler-ara" className={cx(classCtrlCls, 'pl-8')} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ad, okul no ya da sınıf ara" aria-label="Grupta öğrenci ara" autoComplete="off" name="kocluk-uye-ara" />
        </div>
        {duzeyler.length > 1 && (
          <Segmented<string>
            size="sm"
            value={duzey}
            onChange={setDuzey}
            items={[{ value: 'all', label: 'Tümü', id: 'kocluk-uyeler-duzey-all' }, ...duzeyler.map((d) => ({ value: String(d), label: `${d}. sınıf`, id: `kocluk-uyeler-duzey-${d}` }))]}
          />
        )}
        {hata ? (
          <YuklemeHatasi mesaj={hata} onTekrar={oku} />
        ) : !liste ? (
          <Yukleniyor satir={5} />
        ) : !sayi ? (
          <p className="py-8 text-center text-xs text-muted">Grupta öğrenci yok.</p>
        ) : !gorunen.length ? (
          <p className="py-8 text-center text-xs text-muted">Aramaya uyan öğrenci yok.</p>
        ) : (
          <div className={cx('rounded-xl border border-line overflow-hidden', cikiyor && 'opacity-60')} aria-busy={cikiyor}>
            {yazar && (
              <label className="flex items-center gap-3 px-3 py-2 text-xs font-semibold text-fg-2 bg-surface-2/60 border-b border-line cursor-pointer">
                <input type="checkbox" id="kocluk-uyeler-hepsi" className="w-4 h-4 rounded border-line-strong text-brand-fg focus:ring-brand cursor-pointer shrink-0" checked={hepsiSecili} disabled={cikiyor} onChange={hepsiniSec} />
                <span className="flex-1">Listedekilerin hepsini seç</span>
              </label>
            )}
            <ul className="divide-y divide-line max-h-[48vh] overflow-y-auto">
              {gorunen.map((u) => {
                const Satir = yazar ? 'label' : 'div';
                return (
                  <li key={u.id}>
                    <Satir className={cx('flex items-center gap-3 px-3 py-2 text-xs transition-colors', yazar && 'cursor-pointer hover:bg-surface-2')}>
                      {yazar && (
                        <input type="checkbox" className="w-4 h-4 rounded border-line-strong text-brand-fg focus:ring-brand cursor-pointer shrink-0" checked={secili.has(u.id)} disabled={cikiyor} onChange={() => sec(u.id)} />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-fg truncate">{u.ad}</span>
                        <span className="block text-muted truncate">{[u.sinif, u.no ? `No ${u.no}` : ''].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="shrink-0 text-muted tabular-nums" title="Gruba katıldığı gün">
                        {u.giris_at ? kisaTarih(u.giris_at.slice(0, 10)) : ''}
                      </span>
                      {yazar && (
                        <button
                          type="button"
                          className="ui-btn-mini ui-btn-mini-danger shrink-0"
                          disabled={cikiyor}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void cikar([u.id]);
                          }}
                          aria-label={`${u.ad} gruptan çıkar`}
                          title="Gruptan çıkar"
                        >
                          <UserMinus className="w-3.5 h-3.5" aria-hidden />
                        </button>
                      )}
                    </Satir>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
};
export default UyeListesiPenceresi;
