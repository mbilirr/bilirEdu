// ============================================================================
// Aşama 489: TALEP RAPORU — sunucudan gelen özetten Excel sayfaları ve yazdırma sayfası üretir (saf işlevler; test edilir).
//  Veri talep_rapor RPC'sinden gelir; öğrenci verisi içermez.
// ============================================================================
import { DURUM_AD, turAdi, type TalepDurum, type TalepTur } from './talep';

export interface TalepRapor {
  bas: string;
  son: string;
  sayi: { toplam: number; bekliyor: number; onaylandi: number; reddedildi: number; tamamlandi: number; iptal: number };
  turler: Array<{ tur: TalepTur; sayi: number }>;
  ariza: { kapanan: number; ort_gun: number };
  acik_ariza: Array<{ baslik: string; yer: string; eden_ad: string; durum: TalepDurum; acil: boolean; gun: number; created_at: string }>;
  urunler: Array<{ ad: string; adet: number; talep: number }>;
}

export type Hucre = string | number;
export interface RaporSayfasi {
  ad: string;
  satirlar: Hucre[][];
}

const gunYazi = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};
export const raporAraligi = (r: Pick<TalepRapor, 'bas' | 'son'>): string => `${gunYazi(r.bas)} – ${gunYazi(r.son)}`;

/** Excel sayfaları: Özet · Satın alma listesi (ürün toplamlı) · Açık arızalar */
export function raporSayfalari(r: TalepRapor): RaporSayfasi[] {
  const s = r.sayi;
  const ozet: Hucre[][] = [
    ['Talepler raporu', raporAraligi(r)],
    [],
    ['Toplam talep', s.toplam],
    [DURUM_AD.bekliyor, s.bekliyor],
    [DURUM_AD.onaylandi, s.onaylandi],
    [DURUM_AD.reddedildi, s.reddedildi],
    [DURUM_AD.tamamlandi, s.tamamlandi],
    [DURUM_AD.iptal, s.iptal],
    [],
    ['Kapanan arıza', r.ariza.kapanan],
    ['Arıza ortalama kapanma (gün)', r.ariza.ort_gun],
    [],
    ['Tür', 'Talep sayısı'],
    ...r.turler.map((t): Hucre[] => [turAdi(t.tur), t.sayi]),
  ];
  const alim: Hucre[][] = [['Ürün', 'Toplam adet', 'Kaç talepte'], ...r.urunler.map((u): Hucre[] => [u.ad, u.adet, u.talep])];
  const ariza: Hucre[][] = [
    ['Başlık', 'Yer', 'Bildiren', 'Durum', 'Acil', 'Kaç gündür açık', 'Açılış'],
    ...r.acik_ariza.map((a): Hucre[] => [a.baslik, a.yer, a.eden_ad, DURUM_AD[a.durum] || a.durum, a.acil ? 'Evet' : '', a.gun, gunYazi(a.created_at)]),
  ];
  return [
    { ad: 'Özet', satirlar: ozet },
    { ad: 'Satın alma listesi', satirlar: alim },
    { ad: 'Açık arızalar', satirlar: ariza },
  ];
}

const kac = (v: string): string => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Yazdırma sayfası (bağımsız HTML): başlık, özet, ürün toplamları, açık arızalar */
export function raporHtml(r: TalepRapor, kurumAdi: string): string {
  const tablo = (baslik: string, ust: string[], satirlar: Hucre[][]): string =>
    satirlar.length
      ? `<h2>${kac(baslik)}</h2><table><thead><tr>${ust.map((u) => `<th>${kac(u)}</th>`).join('')}</tr></thead><tbody>${satirlar
          .map((s) => `<tr>${s.map((h) => `<td>${kac(String(h))}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      : `<h2>${kac(baslik)}</h2><p class="bos">Kayıt yok.</p>`;
  const [ozet, alim, ariza] = raporSayfalari(r);
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>Talepler raporu</title><style>
body{font:12px/1.5 system-ui,sans-serif;color:#0f172a;margin:24px}h1{font-size:18px;margin:0 0 2px}h2{font-size:13px;margin:18px 0 6px}
.alt{color:#5b6679;margin:0 0 8px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cdd5e2;padding:4px 8px;text-align:left}
th{background:#eaeef5}.bos{color:#5b6679}@media print{body{margin:12mm}}</style></head><body>
<h1>${kac(kurumAdi || 'Talepler')} — Talepler raporu</h1><p class="alt">${kac(raporAraligi(r))}</p>
${tablo('Özet', ['Konu', 'Sayı'], ozet.satirlar.slice(2).filter((x) => x.length === 2 && x[0] !== 'Tür'))}
${tablo('Satın alma listesi (onaylı + tamamlanan)', ['Ürün', 'Toplam adet', 'Kaç talepte'], alim.satirlar.slice(1))}
${tablo('Açık arızalar', ['Başlık', 'Yer', 'Bildiren', 'Durum', 'Acil', 'Gün', 'Açılış'], ariza.satirlar.slice(1))}
</body></html>`;
}

/** Bugünden geriye: ay başı – bugün (Türkiye saati) varsayılan aralık için */
export function varsayilanAralik(bugun: string): { bas: string; son: string } {
  return { bas: `${bugun.slice(0, 7)}-01`, son: bugun };
}
