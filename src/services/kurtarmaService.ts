// ============================================================================
// Aşama 765: MAİLSİZ ŞİFRE YENİLEME — istemci tarafı (sql/765 + api/giris.js 'pin' / 'kimlik' / 'jeton')
//  - Öğrenci kendi kurtarma PIN'ini belirler (kurtarma_pin_kaydet); PIN açık saklanmaz.
//  - Giriş ekranında numara + PIN doğruysa sunucu tek kullanımlık yenileme özeti verir; /?sifre= ile
//    "Şifremi unuttum" e-postasıyla aynı yeni şifre penceresi açılır.
//  - PIN'i olmayan öğrenci: TC + doğum tarihi + anne/baba telefonunun son 4 hanesi; sonra PIN belirlemek zorunlu.
//  - Yetkili (Öğrenciler > Şifre yenile) 15 dakikalık tek kullanımlık QR bağlantısı üretir.
// SQL 765 kurulmadıysa: PIN sorusu hiç çıkmaz, giriş ekranı e-posta yoluna döner, QR düğmesi açıklama gösterir.
// ============================================================================
import { supabase } from '../lib/supabase';
import { robotJetonu, ROBOT_RED } from '../lib/robotKoruma';
import { pinSorunu, tcKuralaUygun } from '../lib/kurtarmaPin';

export const KURTARMA_KURULU_DEGIL = 'Bu özellik henüz açılmadı (Aşama 765 SQL kurulmalı).';

const islevYok = (e: { code?: string; message?: string } | null | undefined): boolean =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|schema cache/i.test(e.message || ''));

/** Öğrencinin PIN'i var mı? zorunlu: TC/doğum tarihiyle yeniledi, PIN belirlemeden geçemez. SQL yoksa ya da öğrenci değilse null. */
export async function kurtarmaPinDurum(): Promise<{ var: boolean; zorunlu: boolean } | null> {
  const { data, error } = await supabase.rpc('kurtarma_pin_durum');
  if (error || !data || !(data as any).ogrenci) return null;
  return { var: !!(data as any).var, zorunlu: !!(data as any).zorunlu };
}

export async function kurtarmaPinKaydet(pin: string): Promise<void> {
  const sorun = pinSorunu(pin);
  if (sorun) throw new Error(sorun);
  const { error } = await supabase.rpc('kurtarma_pin_kaydet', { p_pin: pin });
  if (error) throw new Error(islevYok(error) ? KURTARMA_KURULU_DEGIL : error.message || 'PIN kaydedilemedi.');
}

export type PinSonucu = { ok: true; sifre: string } | { ok: false; mesaj: string; kilitli?: boolean };

async function sunucuyaSor(govde: Record<string, string>, hataMetni: string, kapali: string): Promise<PinSonucu> {
  const robot = await robotJetonu();
  let res: Response;
  try {
    res = await fetch('/api/giris', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...govde, ...(robot ? { robot } : {}) }),
    });
  } catch {
    return { ok: false, mesaj: 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.' };
  }
  const d: any = await res.json().catch(() => null);
  if (res.status === 400 && d?.robot) return { ok: false, mesaj: ROBOT_RED };
  if (res.status === 501) return { ok: false, mesaj: kapali };
  if (!res.ok || !d) return { ok: false, mesaj: 'Şu an doğrulanamadı. Biraz sonra tekrar dene.' };
  if (d.ok && typeof d.sifre === 'string' && d.sifre) return { ok: true, sifre: d.sifre };
  if (d.donduruldu) return { ok: false, mesaj: 'Okulunun hesabı geçici olarak durduruldu. Bilgi için okulunla görüş.' };
  if (d.sinir) return { ok: false, mesaj: 'Bu ağdan çok fazla deneme yapıldı. 10 dakika sonra tekrar dene.' };
  if (d.kilitli)
    return { ok: false, kilitli: true, mesaj: `Çok fazla hatalı deneme. ${Number(d.dakika) || 60} dakika sonra tekrar dene ya da öğretmenine başvur.` };
  const kalan = Number(d.kalan) || 0;
  return { ok: false, mesaj: `${hataMetni} ${kalan > 0 ? `${kalan} hakkın kaldı.` : ''}`.trim() };
}

/** Numara + PIN: doğruysa tek kullanımlık yenileme özeti. Yanlışsa kalan hak / kilit açıklaması. */
export async function pinIleYenile(numara: string, pin: string): Promise<PinSonucu> {
  const no = String(numara || '').trim();
  if (!no) return { ok: false, mesaj: 'Okul numaranı yaz.' };
  if (!/^[0-9]{6}$/.test(pin)) return { ok: false, mesaj: 'Kurtarma PIN\'in 6 rakam.' };
  return sunucuyaSor({ action: 'pin', kimlik: no, pin }, 'Numara ya da PIN hatalı.', 'PIN ile yenileme henüz açılmadı. Öğretmenine başvur.');
}

export type Veli = 'anne' | 'baba';

/** PIN'i olmayan öğrenci: TC + doğum tarihi (YYYY-AA-GG) + seçilen velinin telefonunun son 4 hanesi. */
export async function kimlikIleYenile(numara: string, tc: string, dogum: string, veli: Veli | '', tel4: string): Promise<PinSonucu> {
  const no = String(numara || '').trim();
  if (!no) return { ok: false, mesaj: 'Okul numaranı yaz.' };
  if (!tcKuralaUygun(tc)) return { ok: false, mesaj: 'TC kimlik numarası geçersiz.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dogum)) return { ok: false, mesaj: 'Doğum tarihini seç.' };
  if (veli !== 'anne' && veli !== 'baba') return { ok: false, mesaj: 'Anne mi baba mı, seç.' };
  if (!/^[0-9]{4}$/.test(tel4)) return { ok: false, mesaj: 'Telefonun son 4 rakamını yaz.' };
  return sunucuyaSor(
    { action: 'kimlik', kimlik: no, tc, dogum, veli, tel4 },
    'Bilgiler eşleşmedi.',
    'Bu yol henüz açılmadı. Öğretmenine başvur.'
  );
}

/** Yenileme özetiyle "Şifremi unuttum" bağlantısının aynısını açar (yeni şifre penceresi). */
export function yenilemeSayfasiniAc(sifre: string): void {
  window.location.replace(`/?sifre=${encodeURIComponent(sifre)}`);
}

/** Yetkili: öğrenciye 15 dakikalık tek kullanımlık şifre yenileme bağlantısı (QR). */
export async function sifreJetonuOlustur(studentId: string): Promise<{ adres: string; bitis: Date }> {
  const { data, error } = await supabase.rpc('sifre_jetonu_olustur', { p_student_id: studentId });
  if (error) throw new Error(islevYok(error) ? KURTARMA_KURULU_DEGIL : error.message || 'Bağlantı üretilemedi.');
  const jeton = String((data as any)?.jeton || '');
  if (!jeton) throw new Error('Bağlantı üretilemedi.');
  // Bağlantılar her zaman ana adres (87); yalnız yerel denemede bulunulan adres
  const yerel = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
  const kok = yerel ? window.location.origin : 'https://www.biliredu.com';
  return { adres: `${kok}/?yenile=${jeton}`, bitis: new Date(String((data as any).bitis)) };
}
