// ============================================================================
// Aşama 753: BURSLULUK — kural kontrolü (yalnız uyarı; kaydı engellemez).
//  Kaynak: MEB Özel Öğretim Kurumları Genel Müdürlüğü, 21.11.2024, E-36077160-405.01-119663197
//  (Ocak-Mart, valilik izni, ilkokulda sınav yok, tek oturum, ücret yok, burs şartı açık). Kurallar her yıl yazıyla
//  yenilenir; burada yalnız sınavın kendi bilgisinden çıkan uyarılar vardır, sabit tarih yoktur.
// ============================================================================
import type { BursDilim, BursSinav } from './tipler';

export interface KuralSatiri {
  tur: 'tamam' | 'uyari';
  metin: string;
}

export function kuralKontrol(s: Pick<BursSinav, 'tur' | 'tarih' | 'valilik_tarih' | 'valilik_sayi' | 'duzeyler' | 'dilimler' | 'sayi'>): KuralSatiri[] {
  if (s.tur !== 'kurum') return [];
  const out: KuralSatiri[] = [];
  if (!s.tarih) out.push({ tur: 'uyari', metin: 'Sınav tarihi girilmedi.' });
  else {
    const ay = Number(s.tarih.slice(5, 7));
    out.push(
      ay >= 1 && ay <= 3
        ? { tur: 'tamam', metin: 'Tarih Ocak–Mart içinde' }
        : { tur: 'uyari', metin: 'MEB yazısına göre bursluluk sınavı yalnız Ocak, Şubat ve Mart aylarında yapılabilir.' },
    );
  }
  out.push(
    s.valilik_tarih && s.valilik_sayi.trim()
      ? { tur: 'tamam', metin: `Valilik izni: ${s.valilik_tarih.split('-').reverse().join('.')} · ${s.valilik_sayi.trim()}` }
      : { tur: 'uyari', metin: 'Valilik izninin tarihi ve sayısı girilmedi. Sınav valilik izniyle yapılır.' },
  );
  if (s.duzeyler.some((d) => d <= 4)) out.push({ tur: 'uyari', metin: 'İlkokul (4. sınıf) seçildi. MEB yazısına göre ilkokulda bursluluk sınavı yapılmaz.' });
  if (!s.dilimler.length) out.push({ tur: 'uyari', metin: 'Burs dilimi tanımlanmadı. Bursun oranı, kapsamı ve süresi açık yazılmalı.' });
  else if (s.dilimler.some((d) => !d.kapsam.trim() || !d.sure.trim())) out.push({ tur: 'uyari', metin: 'Her burs diliminin kapsamı ve süresi yazılmalı (veliyi mali taahhüde sokmamak için).' });
  if (s.sayi && s.sayi.aday > 0 && s.sayi.yerlesen < s.sayi.aday)
    out.push({ tur: 'uyari', metin: `${s.sayi.aday - s.sayi.yerlesen} adayın salonu yok. Belgeleri yayımlamadan önce yerleşimi tamamlayın.` });
  if (s.sayi && s.sayi.kvkksiz > 0) out.push({ tur: 'uyari', metin: `${s.sayi.kvkksiz} dış adayın aydınlatma onayı işaretlenmedi.` });
  return out;
}

/** Sınav kuralları belgeye yazılmaya uygun mu (uyarı yoksa) */
export const kurallarTamam = (satirlar: KuralSatiri[]) => satirlar.every((k) => k.tur === 'tamam');

/** Dilimler sıra aralığına göre dizilir ve çakışma aranır (sunucu yalnız biçimi denetler) */
export function dilimSorunu(d: BursDilim[]): string | null {
  const s = [...d].sort((a, b) => a.bas - b.bas);
  for (let i = 0; i < s.length; i++) {
    const x = s[i];
    if (!(x.bas >= 1) || !(x.bit >= x.bas)) return 'Her dilimde sıra aralığı 1 ya da daha büyük olmalı ve "bitiş" başlangıçtan küçük olmamalı.';
    if (!(x.oran >= 1 && x.oran <= 100)) return 'Burs oranı %1 ile %100 arasında olmalı.';
    if (i > 0 && x.bas <= s[i - 1].bit) return `Dilimler çakışıyor: ${s[i - 1].bas}–${s[i - 1].bit} ve ${x.bas}–${x.bit}.`;
  }
  return null;
}
