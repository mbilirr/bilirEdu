// ============================================================================
// Aşama 740 (B2-01, B2-02, B9-03 / K3): OYUN TÜRLERİ — tek yer
// Tür adları, savunma can sayısı ve "pekiştirme" türleri istemcide yalnız burada yazılır; öğretmen ekranları,
// girişsiz oyun sayfası ve öğrenci ekranları buradan okur. Sunucudaki karşılıkları (api/_oyun.js MOD_ADI,
// SAVUNMA_CAN) testle eşitlenir (tests/oyunTur740.test.ts): biri değişip öteki unutulursa test kırılır.
// Bu dosya supabase'e bağlanmaz (girişsiz oyun sayfası da içe aktarır).
// ============================================================================
export type OyunMod = 'quiz' | 'cark' | 'bulmaca' | 'hafiza' | 'savunma';

export const MOD_AD: Record<OyunMod, string> = { quiz: 'Soru yarışı', cark: 'Kelime çarkı', bulmaca: 'Bulmaca', hafiza: 'Hafıza', savunma: 'Savunma' };

/** Savunmada başlangıç canı (sunucudaki SAVUNMA_CAN ile aynı; oyun sayfası sunucunun yanıtını önceler) */
export const SAVUNMA_CAN = 3;

/** Aşama 740 (K3): sonucu bilgi ölçümü değil pekiştirme sayılan türler. Hafızada yanlış eşleşme hatırlamadan,
 *  çarkta puan şanstan etkilenir; bu oyunların doğru oranı kazanım / ortalama başarıya katılmaz, "pekiştirme" diye ayrı gösterilir. */
export const PEKISTIRME_MODLARI: readonly OyunMod[] = ['hafiza', 'cark'];
export const pekistirmeMi = (mod: string): boolean => (PEKISTIRME_MODLARI as readonly string[]).includes(mod);
export const PEKISTIRME_NOTU = 'Hafıza ve Kelime çarkı sonuçları pekiştirmedir; ortalama başarıya ve kazanım başarısına katılmaz.';

/** Aşama 744 (B9-01): çarkta puan şansa da bağlı (dilim değeri, İFLAS, harf sayısı; bir kelime 5.000 puanı geçebilir,
 *  soru yarışında soru en çok 150). Puan oyun içi eğlencedir; öğrenciyi karşılaştırmak için doğru sayısına bakılır. */
export const puanSansaBagli = (mod: string): boolean => mod === 'cark';
export const CARK_PUAN_NOTU_OGRETMEN = 'Kelime çarkında puan şansa da bağlıdır (dilim, İFLAS). Öğrencileri karşılaştırırken puana değil bildiği kelime sayısına bakın.';
export const CARK_PUAN_NOTU_OGRENCI = 'Çarkta puan biraz da şansa bağlı. Asıl önemli olan bildiğin kelimeler.';
