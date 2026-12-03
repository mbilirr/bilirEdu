// ============================================================================
// Aşama 495: Haftam › PLANSIZ DERS — Word planı olmayan öğretmen için, seçilen kazanımdan ve soru bankasından (isteğe bağlı) kısa bir
// ders akışı kurar: Giriş (soru) › İşleniş (soru) › Kapanış (kilit soru). Saf işlev; hiçbir şey kaydedilmez, öğrenci verisi yok.
// ============================================================================
import type { Adim, Ders, Evre } from './okuyucu';

export interface PlansizKazanim { code: string; text: string; konu: string }
export interface PlansizSoru { metin: string; cevap: string }

const bosAdim = (o: Partial<Adim>): Adim => ({ metin: '', sor: [], alinti: [], tahta: [], sayfa: [], gruplama: false, ...o });
const bosEvre = (o: Partial<Evre>): Evre => ({
  bas: null, bit: null, ad: '', baslik: '', ogretmen: '', ogrenci: '', adimlar: [], zenginlestirme: '', destekleme: '', gunlukYasam: '', beceriler: '', bilesenler: '', materyaller: [], diger: [], ...o,
});
const kisa = (x: string, n: number) => (x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x);
const YEDEK_SORU = 'Bu kazanımda ne öğrendiniz? Kendi cümlenizle anlatın.';

/** En çok 3 soru kullanılır; eksikse son soru kazanımı kendi cümleyle anlatma sorusuna döner */
export function plansizDers(k: PlansizKazanim, sorular: PlansizSoru[]): Ders {
  const s = sorular.slice(0, 3);
  const [s1, s2, s3] = [s[0], s[1], s[2] || s[s.length - 1]];
  const kapanis = s.length >= 3 ? s3 : undefined;
  return {
    no: 1,
    ad: kisa(k.konu || k.text, 120),
    hedef: kisa(k.text, 300),
    bilesenler: [],
    kavramlar: [],
    onkosul: '',
    olcme: '',
    materyaller: [],
    oncesi: { ogretmen: '', ogrenci: '' },
    sonrasi: { ogretmen: '', ogrenci: '' },
    evreler: [
      bosEvre({ ad: 'GİRİŞ', baslik: 'Kazanımı tanıyalım', bas: 0, bit: 8, adimlar: [bosAdim({ metin: 'Kazanımı öğrencilerle birlikte okuyun ve ilk soruyu sorun.', tahta: [kisa(k.text, 140)], sor: s1 ? [s1.metin] : [], cevap: s1?.cevap || undefined })] }),
      bosEvre({ ad: 'İŞLENİŞ', baslik: kisa(k.konu || 'Konuyu işleyelim', 80), bas: 8, bit: 30, adimlar: [bosAdim({ metin: 'Konuyu kendi anlatımınızla işleyin; ardından soruyu sorun.', sor: s2 ? [s2.metin] : [], cevap: s2?.cevap || undefined })] }),
      bosEvre({
        ad: 'KAPANIŞ', baslik: 'Kontrol edelim', bas: 30, bit: 40, ogrenci: 'kazanımı kendi cümleleriyle anlatabilir.',
        adimlar: [bosAdim({ metin: 'Kilit soruyu sorun; herkes cevaplayabiliyor mu bakın.', sor: [kapanis ? kapanis.metin : YEDEK_SORU], cevap: kapanis?.cevap || undefined })],
      }),
    ],
    oneriler: [],
    kitap: '',
    kaynaklar: [],
    diger: [],
  };
}
