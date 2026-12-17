// ============================================================================
// Aşama 759: RAPORLAR — seçili kurum sınavının düzey ve okul dağılımı (yalnız sayılar; burs_rapor) ve Excel.
//  Excel: Özet + Düzeyler + Okullar + Sonuç listesi (aday no, ad, okul, düzey, D/Y/B, puan, sıra, karar). Veli iletişimi YAZILMAZ.
// ============================================================================
import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { EmptyState } from '../../ui/kit';
import { Yukleniyor, YuklemeHatasi } from '../../ui/Durum';
import { hataBildir } from '../../../lib/bildirim';
import { oranYaz } from '../../../lib/bursluluk/puan';
import { dosyaAdi, type BursRapor, type BursSinav } from '../../../lib/bursluluk/tipler';
import { bursRapor, bursSonuclar } from '../../../services/burslulukService';
import { BosSinav } from './Adaylar';

const yuzde = (a: number, b: number) => (b ? `%${Math.round((a / b) * 100)}` : '—');
const sayiYaz = (n: number | null | undefined) => (n === null || n === undefined ? '—' : String(Number(n)).replace('.', ','));

export const Raporlar: React.FC<{ sinav: BursSinav | null; onSinavlar: () => void }> = ({ sinav, onSinavlar }) => {
  const [r, setR] = useState<BursRapor | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const sinavId = sinav?.id;

  const oku = useCallback(() => {
    if (!sinavId) return;
    return bursRapor(sinavId)
      .then((x) => {
        setR(x || { duzeyler: [], okullar: [], anonim: 0 });
        setHata(null);
      })
      .catch((e) => setHata(e instanceof Error ? e.message : 'Rapor okunamadı.'));
  }, [sinavId]);
  useEffect(() => {
    setR(null);
    void oku();
  }, [oku]);

  if (!sinav) return <BosSinav onSinavlar={onSinavlar} />;
  const toplam = (r?.duzeyler || []).reduce(
    (t, d) => ({ aday: t.aday + d.aday, dis: t.dis + d.dis, geldi: t.geldi + d.geldi, puanli: t.puanli + d.puanli, burslu: t.burslu + d.burslu, tam: t.tam + d.tam, gonderildi: t.gonderildi + d.gonderildi }),
    { aday: 0, dis: 0, geldi: 0, puanli: 0, burslu: 0, tam: 0, gonderildi: 0 },
  );

  const excel = async () => {
    if (!r) return;
    setMesgul(true);
    try {
      const [XLSX, liste] = await Promise.all([import('xlsx'), bursSonuclar(sinav.id)]);
      const wb = XLSX.utils.book_new();
      const ozet = [
        ['Sınav', sinav.ad],
        ['Eğitim yılı', sinav.yil],
        ['Tarih', sinav.tarih || ''],
        ['Aday', toplam.aday],
        ['Dış aday', toplam.dis],
        ['Sınava giren', toplam.geldi],
        ['Burs kazanan', toplam.burslu],
        ['Tam burs', toplam.tam],
        ['Sonucu gönderilen', toplam.gonderildi],
        ['Anonimleştirilen', r.anonim],
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ozet), 'Özet');
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['Sınıf', 'Aday', 'Dış aday', 'Giren', 'Puanlı', 'Ortalama', 'En yüksek', 'Burslu', 'Tam burs', 'Gönderildi'],
          ...r.duzeyler.map((d) => [d.duzey, d.aday, d.dis, d.geldi, d.puanli, d.ortalama ?? '', d.en_yuksek ?? '', d.burslu, d.tam, d.gonderildi]),
        ]),
        'Düzeyler',
      );
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Okul', 'Aday', 'Giren', 'Burslu'], ...r.okullar.map((o) => [o.okul, o.aday, o.geldi, o.burslu])]), 'Okullar');
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          ['Aday No', 'Ad Soyad', 'Okul', 'Sınıf', 'Doğru', 'Yanlış', 'Boş', 'Açık Uçlu', 'Puan', 'Sıra', 'Eşit', 'Öneri', 'Karar', 'Sonuç gönderildi'],
          ...liste.map((a) => [a.aday_no, a.ad_soyad, a.okul, a.duzey, a.d ?? '', a.y ?? '', a.b ?? '', a.acik ?? '', a.puan ?? '', a.sira_no ?? '', a.esit ? 'Evet' : '', a.sira_no === null ? '' : oranYaz(a.oneri_oran), a.karar_oran === null ? '' : oranYaz(a.karar_oran), a.sonuc_at ? a.sonuc_at.slice(0, 10) : '']),
        ]),
        'Sonuçlar',
      );
      XLSX.writeFile(wb, `${dosyaAdi(`Bursluluk ${sinav.ad} Rapor`)}.xlsx`);
    } catch (e) {
      hataBildir('Excel hazırlanamadı', e instanceof Error ? e.message : undefined);
    } finally {
      setMesgul(false);
    }
  };

  const Kutu: React.FC<{ n: string | number; ad: string }> = ({ n, ad }) => (
    <div className="rounded-lg bg-surface-2 px-3 py-2">
      <div className="text-lg font-semibold text-fg tabular-nums">{n}</div>
      <div className="text-xs text-muted">{ad}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          {sinav.ad} · yalnız sayılar{r?.anonim ? ` · ${r.anonim} aday anonimleştirildi` : ''}
        </p>
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm h-8 w-28 text-xs" onClick={() => void excel()} disabled={!r || !toplam.aday || mesgul} aria-busy={mesgul}>
          <Download className="w-3.5 h-3.5" aria-hidden /> {mesgul ? 'Hazırlanıyor…' : 'Excel indir'}
        </button>
      </div>
      {hata && !r ? (
        <YuklemeHatasi mesaj={hata} onTekrar={oku} />
      ) : !r ? (
        <Yukleniyor metin="Rapor hazırlanıyor…" />
      ) : !toplam.aday ? (
        <div className="ui-card">
          <EmptyState icon={BarChart3} title="Raporlanacak aday yok" description="Adaylar eklendikçe ve puanlar girildikçe rapor dolar." />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Kutu n={toplam.aday} ad={`aday · ${toplam.dis} dış`} />
            <Kutu n={yuzde(toplam.geldi, toplam.aday)} ad={`katılım · ${toplam.geldi} giren`} />
            <Kutu n={toplam.burslu} ad={`burs · ${toplam.tam} tam`} />
            <Kutu n={toplam.gonderildi} ad="sonucu gönderilen" />
          </div>
          <div className="ui-card overflow-hidden">
            <p className="ui-eyebrow px-3 pt-3">Sınıf düzeyleri</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-fg-2 mt-2">
                <thead className="bg-surface-2 text-muted">
                  <tr>
                    {['Sınıf', 'Aday', 'Giren', 'Katılım', 'Ortalama', 'En yüksek', 'Burslu'].map((b, i) => (
                      <th key={b} scope="col" className={i > 3 && i < 6 ? 'px-3 py-2 font-medium hidden sm:table-cell' : 'px-3 py-2 font-medium'}>
                        {b}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {r.duzeyler.map((d) => (
                    <tr key={d.duzey}>
                      <td className="px-3 py-2 font-medium text-fg">{d.duzey}. sınıf</td>
                      <td className="px-3 py-2">{d.aday}</td>
                      <td className="px-3 py-2">{d.geldi}</td>
                      <td className="px-3 py-2">{yuzde(d.geldi, d.aday)}</td>
                      <td className="px-3 py-2 hidden sm:table-cell">{sayiYaz(d.ortalama)}</td>
                      <td className="px-3 py-2 hidden sm:table-cell">{sayiYaz(d.en_yuksek)}</td>
                      <td className="px-3 py-2">
                        {d.burslu}
                        {d.tam ? <span className="text-muted"> · {d.tam} tam</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="ui-card overflow-hidden">
            <p className="ui-eyebrow px-3 pt-3">Okullar (en çok aday gelen 30)</p>
            <ul className="divide-y divide-line mt-2">
              {r.okullar.map((o) => (
                <li key={o.okul} className="flex items-center gap-3 px-3 py-2 text-xs">
                  <span className="min-w-0 flex-1 truncate text-fg">{o.okul}</span>
                  <span className="tabular-nums text-fg-2 w-16 text-right">{o.aday} aday</span>
                  <span className="tabular-nums text-muted w-16 text-right hidden sm:inline">{o.geldi} giren</span>
                  <span className="tabular-nums text-fg-2 w-16 text-right">{o.burslu} burs</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
};
