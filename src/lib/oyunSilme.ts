// ============================================================================
// Aşama 740 (B5-01): oyun silme onayının saf hesapları (ekran ve test aynı işlevleri kullanır)
// ============================================================================
/** silmeden önce ne gideceği: sonucu olan öğrenci, bitiren, oyunu içeren (görülebilen) turnuva */
export interface SilmeEtkisi {
  ogrenci: number;
  bitiren: number;
  turnuva: number;
}

/** onay penceresindeki açıklama (saf; test edilir) */
export function silmeYazisi(ad: string, e: SilmeEtkisi | null): string {
  if (!e) return `"${ad}" oyununun bağlantıları çalışmaz olur ve bütün sonuçları silinir. Bu işlem geri alınamaz.`;
  const parca: string[] = [];
  if (e.ogrenci > 0) {
    const yarim = e.ogrenci - e.bitiren;
    parca.push(`${e.ogrenci} öğrencinin sonucu${yarim > 0 ? ` (${e.bitiren} bitirdi, ${yarim} yarım)` : ''} kalıcı olarak silinir.`);
  } else parca.push('Henüz oynayan yok; silinecek sonuç yok.');
  if (e.turnuva > 0) parca.push(`Oyun ${e.turnuva} turnuvadan çıkar; turnuva sırası değişir.`);
  parca.push('Bu işlem geri alınamaz.');
  return `"${ad}" silinirse bağlantıları çalışmaz. ${parca.join(' ')}`;
}

/** sonucu olan, hâlâ açık oyunda silmek yerine kapatmak önerilir */
export const kapatOnerilir = (e: SilmeEtkisi | null, acik: boolean): boolean => acik && !!e && e.ogrenci > 0;
