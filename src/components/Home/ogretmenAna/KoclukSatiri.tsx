// ============================================================================
// Aşama 492: Öğretmen ana sayfası › KOÇLUK GRUPLARIM — koçun kendi açık grupları (en çok 3; uyarısı çok olan önce).
// Tek küçük istek (kocluk_grup_listesi, sql/490); liste ve grup sayfasıyla AYNI sayılar (uyarılı öğrenci sayısı).
// Yalnız "Koçluk grupları" bölümü açık kurumda ve koçun en az bir açık grubu varsa çizilir (kapalıysa istek de atılmaz).
// Yeni deneme sonucu / soru kaydı gelince canlı sinyalle, sekmeye dönünce yeniden okunur. Liste büyümez (sabit boy).
// Aşama 512: üstte "Bu hafta" şeridi (kocluk_haftalik_ozet, sql/512): plan uyumu, öz değerlendirme, görüşme, öğrenci mesajı.
//   Öz değerlendirme / mesaj gelince koçun kanalındaki 'kocluk' sinyaliyle yenilenir. SQL yoksa şerit çizilmez.
// ============================================================================
import React, { useEffect, useState } from 'react';
import { dataService } from '../../../services/dataService';
import { useTabloSurumu } from '../../../lib/tabloSurumu';
import { altSayfaIste } from '../../../lib/useHistoryState';
import { koclukGruplari, koclukHaftalikOzet } from '../../../services/koclukService';
import { duzeylerYazisi, haftalikHucreler, type KoclukGrup, type KoclukHaftalikOzet } from '../../../lib/kocluk';
import { useOgretmenAnaBaglam } from './useOgretmenAnaSayfa';

const TABLOLAR = ['deneme_results', 'deneme_exams', 'question_logs', 'kocluk'] as const;

export function KoclukSatiri() {
  const { onNavigateTab } = useOgretmenAnaBaglam();
  const acik = dataService.canKocluk();
  const surum = useTabloSurumu(TABLOLAR, acik);
  const [liste, setListe] = useState<KoclukGrup[]>([]);
  const [ozet, setOzet] = useState<KoclukHaftalikOzet | null>(null);
  const [donus, setDonus] = useState(0);
  useEffect(() => {
    if (!acik) return;
    const don = () => document.visibilityState === 'visible' && setDonus((n) => n + 1);
    document.addEventListener('visibilitychange', don);
    return () => document.removeEventListener('visibilitychange', don);
  }, [acik]);
  useEffect(() => {
    if (!acik) return;
    let iptal = false;
    koclukGruplari(false)
      .then((l) => !iptal && setListe(l.filter((g) => g.benim && !g.arsiv_at)))
      .catch(() => !iptal && setListe([])); // ana sayfa kartı sessiz: hata olursa kart çizilmez
    koclukHaftalikOzet().then((o) => !iptal && setOzet(o));
    return () => {
      iptal = true;
    };
  }, [acik, surum, donus]);
  if (!acik || !liste.length) return null;
  const sirali = [...liste].sort((a, b) => b.uyari_sayisi - a.uyari_sayisi || a.ad.localeCompare(b.ad, 'tr'));
  // bir öğrenci birden çok grupta olabilir: öğrenci toplamı yerine uyarılı GRUP sayısı yazılır (çift sayım yok)
  const uyarili = liste.filter((g) => g.uyari_sayisi > 0).length;
  const hucreler = haftalikHucreler(ozet);
  const git = (id: string | null) => {
    altSayfaIste('students.tab', 'kocluk');
    altSayfaIste('kocluk.grup', id);
    onNavigateTab('students');
  };
  return (
    <section className="od-card" aria-labelledby="og-h-kocluk" id="og-kocluk">
      <div className="od-card-h">
        <div>
          <h2 id="og-h-kocluk">
            Koçluk gruplarım {uyarili > 0 && <span className="og-count">{uyarili}</span>}
          </h2>
          <p>{uyarili > 0 ? `${uyarili} grupta dikkat gerektiren öğrenci var` : 'Deneme ve soru çözümü: dikkat gerektiren öğrenci yok'}</p>
        </div>
        <button type="button" className="od-link" onClick={() => git(null)}>
          Tümü
        </button>
      </div>
      {hucreler.length > 0 && (
        <div className={'og-hafta' + (hucreler.length === 3 ? ' n3' : '')} aria-label="Bu hafta">
          {hucreler.map((h) => (
            <div key={h.id} className={'h' + (h.vurgu ? ' v' : '')}>
              <span className="e">{h.e}</span>
              <b>{h.deger}</b>
              <span className="a" title={h.alt}>{h.alt}</span>
            </div>
          ))}
        </div>
      )}
      <ul className="og-todo">
        {sirali.slice(0, 3).map((g) => (
          <li key={g.id}>
            <span className="bar" />
            <span className="t">
              <b title={g.ad}>{g.ad}</b>
              <span>
                {[duzeylerYazisi(g.duzeyler.map((d) => d.duzey)), `${g.uye_sayisi} öğrenci`, g.uyari_sayisi ? `${g.uyari_sayisi} öğrencide uyarı` : 'uyarı yok'].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="age" />
            <button type="button" className="ak-btn w-28 primary" onClick={() => git(g.id)}>
              Grubu aç
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
export default KoclukSatiri;
