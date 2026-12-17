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
  if (!e) return `"${ad}" oyununun bağlantıları çalışmaz olur ve bütün sonuçları silinir.`;
  const parca: string[] = [];
  if (e.ogrenci > 0) {
    const yarim = e.ogrenci - e.bitiren;
    parca.push(`${e.ogrenci} öğrencinin sonucu${yarim > 0 ? ` (${e.bitiren} bitirdi, ${yarim} yarım)` : ''} kalıcı olarak silinir.`);
  } else parca.push('Henüz oynayan yok; silinecek sonuç yok.');
  if (e.turnuva > 0) parca.push(`Oyun ${e.turnuva} turnuvadan çıkar; turnuva sırası değişir.`);
  return `"${ad}" silinirse bağlantıları çalışmaz. ${parca.join(' ')}`;
}

/** Aşama 744: onay penceresinde ayrı, belirgin kutuda yazılır (Mustafa: "emin misiniz, silinen oyun geri alınamaz") */
export const SILME_UYARI = 'Silinen oyun geri alınamaz. Sonuçlar, kazanım raporu ve turnuvadaki yeri de geri gelmez.';

/** sonucu olan, hâlâ açık oyunda silmek yerine kapatmak önerilir */
export const kapatOnerilir = (e: SilmeEtkisi | null, acik: boolean): boolean => acik && !!e && e.ogrenci > 0;
