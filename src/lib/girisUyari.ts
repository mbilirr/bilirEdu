// ============================================================================
// Aşama 439: GİRİŞ UYARILARI — metinler (Aşama 444: cihaz adı) (saf işlev; sınanır). Gösterim: services/girisYardimci.ts (ortak bildirim).
// ============================================================================
/** Aşama 439: başarılı girişte gösterilen güvenlik uyarısı (sunucu hesaplar; adres yalnız kişinin kendisine gösterilir) */
export interface GirisUyari {
  hatali: number;
  /** Aşama 444: cihaz = denemenin tarayıcı bilgisi (user-agent; 339'dan beri kaydediliyordu, ekrana gelmiyordu) */
  hatalar: Array<{ t: string; ip: string; cihaz?: string }>;
  yeniAdres: boolean;
  ip: string;
}

/**
 * Aşama 444: tarayıcı bilgisinden okunur cihaz adı ("iPhone · Safari", "Windows bilgisayar · Chrome").
 * Tanınmazsa boş; tarayıcı olmayan bir araçtan geldiyse (Mozilla izi yok) "Tarayıcı dışı araç".
 */
export function cihazAdi(ua?: string | null): string {
  const u = String(ua || '').trim();
  if (!u) return '';
  if (!/mozilla|opera/i.test(u)) return 'Tarayıcı dışı araç';
  const cihaz = /ipad/i.test(u)
    ? 'iPad'
    : /iphone|ipod/i.test(u)
      ? 'iPhone'
      : /android/i.test(u)
        ? /mobile/i.test(u) ? 'Android telefon' : 'Android tablet'
        : /windows/i.test(u)
          ? 'Windows bilgisayar'
          : /cros/i.test(u)
            ? 'Chromebook'
            : /macintosh|mac os x/i.test(u)
              ? 'Mac'
              : /linux/i.test(u)
                ? 'Linux bilgisayar'
                : '';
  const tarayici = /edg(e|a|ios)?\//i.test(u)
    ? 'Edge'
    : /opr\/|opera/i.test(u)
      ? 'Opera'
      : /samsungbrowser/i.test(u)
        ? 'Samsung Internet'
        : /yabrowser/i.test(u)
          ? 'Yandex'
          : /firefox|fxios/i.test(u)
            ? 'Firefox'
            : /crios|chrome|chromium/i.test(u)
              ? 'Chrome'
              : /safari/i.test(u)
                ? 'Safari'
                : '';
  return [cihaz, tarayici].filter(Boolean).join(' · ');
}

const zamanYazi = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const bugun = new Date();
  const ayniGun = d.toDateString() === bugun.toDateString();
  const saat = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return ayniGun ? `bugün ${saat}` : `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} ${saat}`;
};

/** buCihaz: bu girişin tarayıcı bilgisi (navigator.userAgent); "yeni ağ" uyarısında gösterilir */
export function girisUyarisiMetni(u: GirisUyari, buCihaz?: string): Array<{ tur: 'hata' | 'bilgi'; baslik: string; ayrinti: string }> {
  const out: Array<{ tur: 'hata' | 'bilgi'; baslik: string; ayrinti: string }> = [];
  const degil = 'Siz değilseniz profil menüsünden şifrenizi değiştirin.';
  if (u.hatali > 0) {
    const son = u.hatalar[0];
    const nerede = son ? `En son ${zamanYazi(son.t)}${son.ip ? `, adres ${son.ip}` : ''}. ` : '';
    // Aşama 444: hangi cihazlardan (son 3 denemedeki farklı cihazlar)
    const cihazlar = [...new Set(u.hatalar.map((h) => cihazAdi(h.cihaz)).filter(Boolean))];
    const hangi = cihazlar.length ? `Cihaz: ${cihazlar.join(', ')}. ` : '';
    out.push({ tur: 'hata', baslik: `Son girişinizden bu yana ${u.hatali} hatalı giriş denemesi`, ayrinti: `${nerede}${hangi}${degil}` });
  }
  if (u.yeniAdres) {
    const bu = cihazAdi(buCihaz); // Aşama 444
    out.push({ tur: 'bilgi', baslik: 'Bu ağdan ilk kez giriş yapıldı', ayrinti: `${bu ? `Cihaz: ${bu}. ` : ''}${u.ip ? `Adres ${u.ip}. ` : ''}${degil}` });
  }
  return out;
}

