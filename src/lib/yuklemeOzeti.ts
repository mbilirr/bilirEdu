// Aşama 666: Excel öğrenci yüklemesi önizlemesinin özeti (kaç yeni, kaç zaten kayıtlı, kaç hatalı, kaç yeni sınıf)
export const KAYITLI_NUMARA_HATASI = 'Bu numara sistemde kayıtlı';

export type YuklemeSatiri = { isValid: boolean; validationError?: string; isNewClass?: boolean; className?: string };
export type YuklemeOzeti = { yuklenecek: number; kayitli: number; hatali: number; yeniSinif: number };

const sinifAnahtari = (ad: string) => ad.toLocaleLowerCase('tr').replace(/[\s/-]+/g, '');

export function yuklemeOzeti(rows: YuklemeSatiri[]): YuklemeOzeti {
  const yeni = new Set<string>();
  let yuklenecek = 0;
  let kayitli = 0;
  let hatali = 0;
  for (const r of rows) {
    if (r.isValid) {
      yuklenecek++;
      if (r.isNewClass && r.className) yeni.add(sinifAnahtari(r.className));
    } else if (r.validationError === KAYITLI_NUMARA_HATASI) kayitli++;
    else hatali++;
  }
  return { yuklenecek, kayitli, hatali, yeniSinif: yeni.size };
}
