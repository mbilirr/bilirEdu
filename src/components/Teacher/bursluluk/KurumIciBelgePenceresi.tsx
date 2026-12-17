// ============================================================================
// Aşama 754: KURUM İÇİ SINAV BELGESİ — kendi öğrencilerimize sınav uygularken isteğe bağlı giriş belgesi.
//  Veritabanına hiçbir şey yazılmaz: öğrenci ve sınıf listesi uygulamadaki kayıtlardan, deneme adı/tarihi isteğe bağlı
//  olarak Deneme listesinden (yalnız okunur) alınır. Aday no = öğrenci numarası; salon = sınıf adı (değiştirilebilir).
//  Deneme sayfasına ve verisine DOKUNULMAZ.
// ============================================================================
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../ui/kit';
import { FieldLabel, SelectBox, chipCls, inputCls } from '../FormParts';
import { basariBildir } from '../../../lib/bildirim';
import { getKurumBrand } from '../../../lib/kurumBrand';
import { dosyaAdi, egitimYili } from '../../../lib/bursluluk/tipler';
import { dataService } from '../../../services/dataService';

const KURALLAR = ['Sınavdan 10 dakika önce salonda olun.', 'Bu belgeyi yanınızda getirin.', 'Telefon ve akıllı saat salona alınmaz.', 'Kurşun kalem ve silgi yanınızda olsun.'].join('\n');

export const KurumIciBelgePenceresi: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const siniflar = useMemo(() => [...dataService.getClasses()].sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true })), []);
  const [denemeler, setDenemeler] = useState<Array<{ id: string; name: string; examDate: string }>>([]);
  const [f, setF] = useState({ ad: '', tarih: '', saat: '', sure: '' as number | '', yer: '', kurallar: KURALLAR, salonSinif: true });
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    let iptal = false;
    // Deneme listesi yalnız ad ve tarih önermek için okunur; okunamazsa (bölüm kapalı vb.) alan elle doldurulur
    import('../../../services/denemeService')
      .then((m) => m.listExams())
      .then((l) => !iptal && setDenemeler(l.slice(0, 30).map((e) => ({ id: e.id, name: e.name, examDate: e.examDate }))))
      .catch(() => undefined);
    return () => {
      iptal = true;
    };
  }, []);

  const ogrenciler = useMemo(
    () =>
      dataService
        .getAllStudents()
        .filter((o) => secili.has(o.classId) && o.status !== 'inactive' && !o.isSuspended)
        .sort((a, b) => a.className.localeCompare(b.className, 'tr', { numeric: true }) || (Number(a.studentNumber) || 0) - (Number(b.studentNumber) || 0) || a.name.localeCompare(b.name, 'tr')),
    [secili],
  );

  const hazirla = async () => {
    if (f.ad.trim().length < 2) return setHata('Sınavın adını yazın.');
    if (!ogrenciler.length) return setHata('En az bir sınıf seçin.');
    setMesgul(true);
    setHata(null);
    try {
      const { girisBelgesiPdf } = await import('../../../lib/bursluluk/belgePdf');
      const b = getKurumBrand();
      const sira = new Map<string, number>();
      await girisBelgesiPdf(
        { ad: f.ad.trim(), yil: egitimYili(new Date()), tarih: f.tarih || null, saat: f.saat || null, sure_dk: f.sure || null, bina: f.yer.trim(), kurallar: f.kurallar, bursluluk: false },
        ogrenciler.map((o) => {
          const n = (sira.get(o.classId) || 0) + 1;
          sira.set(o.classId, n);
          return { aday_no: o.studentNumber || '—', ad_soyad: o.name, okul: b.name, sinif: o.className, salon: f.salonSinif ? o.className : null, sira: f.salonSinif ? n : null };
        }),
        { ad: b.name, logo: b.logo },
        `Sinav_Giris_Belgeleri_${dosyaAdi(f.ad)}.pdf`,
      );
      basariBildir(`${ogrenciler.length} belge hazırlandı`);
      onClose();
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'PDF hazırlanamadı.');
      setMesgul(false);
    }
  };

  return (
    <Modal
      open
      onClose={mesgul ? () => undefined : onClose}
      size="sm"
      title="Kurum içi sınav belgesi"
      description={`${ogrenciler.length} öğrenci · kayıt tutulmaz, yalnız PDF`}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-24 text-xs" onClick={onClose} disabled={mesgul}>
            Vazgeç
          </button>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm h-8 w-24 text-xs" onClick={() => void hazirla()} disabled={mesgul} aria-busy={mesgul}>
            {mesgul ? 'Hazırlanıyor…' : 'PDF indir'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {denemeler.length > 0 && (
          <div>
            <FieldLabel htmlFor="ki-deneme" optional>
              Denemeden al
            </FieldLabel>
            <SelectBox
              id="ki-deneme"
              defaultValue=""
              onChange={(e) => {
                const d = denemeler.find((x) => x.id === e.target.value);
                if (d) setF((x) => ({ ...x, ad: d.name, tarih: d.examDate || x.tarih }));
              }}
            >
              <option value="">Seçin (ad ve tarih dolar)</option>
              {denemeler.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {d.examDate ? ` · ${d.examDate.split('-').reverse().join('.')}` : ''}
                </option>
              ))}
            </SelectBox>
          </div>
        )}
        <div>
          <FieldLabel htmlFor="ki-ad">Sınav adı</FieldLabel>
          <input id="ki-ad" className={inputCls} value={f.ad} maxLength={120} onChange={(e) => set('ad', e.target.value)} placeholder="8. Sınıf LGS Denemesi 3" />
        </div>
        <div className="grid gap-3 grid-cols-3">
          <div>
            <FieldLabel htmlFor="ki-tarih">Tarih</FieldLabel>
            <input id="ki-tarih" type="date" className={inputCls} value={f.tarih} onChange={(e) => set('tarih', e.target.value)} />
          </div>
          <div>
            <FieldLabel htmlFor="ki-saat">Saat</FieldLabel>
            <input id="ki-saat" type="time" className={inputCls} value={f.saat} onChange={(e) => set('saat', e.target.value)} />
          </div>
          <div>
            <FieldLabel htmlFor="ki-sure">Süre (dk)</FieldLabel>
            <input id="ki-sure" type="number" inputMode="numeric" min={10} max={300} className={inputCls} value={f.sure} onChange={(e) => set('sure', e.target.value ? Number(e.target.value) : '')} />
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="ki-yer" optional>
            Sınav yeri
          </FieldLabel>
          <input id="ki-yer" className={inputCls} value={f.yer} maxLength={160} onChange={(e) => set('yer', e.target.value)} />
        </div>
        <div>
          <FieldLabel>Sınıflar</FieldLabel>
          {siniflar.length ? (
            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto" role="group" aria-label="Sınıflar">
              {siniflar.map((c) => {
                const on = secili.has(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    className={chipCls(on)}
                    onClick={() =>
                      setSecili((s) => {
                        const y = new Set(s);
                        if (on) y.delete(c.id);
                        else y.add(c.id);
                        return y;
                      })
                    }
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted">Görebildiğiniz sınıf yok.</p>
          )}
        </div>
        <label className="flex items-center gap-2 text-xs text-fg-2">
          <input type="checkbox" className="w-4 h-4 accent-[var(--color-brand)]" checked={f.salonSinif} onChange={(e) => set('salonSinif', e.target.checked)} />
          Salon olarak öğrencinin sınıfı, sıra olarak sınıf içi numara sırası yazılsın
        </label>
        <div>
          <FieldLabel htmlFor="ki-kural">Belgedeki kurallar</FieldLabel>
          <textarea id="ki-kural" className={`${inputCls} min-h-24`} value={f.kurallar} maxLength={1200} onChange={(e) => set('kurallar', e.target.value)} />
        </div>
        {hata && (
          <p role="alert" className="text-xs font-semibold text-danger-fg">
            {hata}
          </p>
        )}
      </div>
    </Modal>
  );
};
