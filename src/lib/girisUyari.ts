// ============================================================================
// Aşama 439: GİRİŞ UYARILARI — metinler (saf işlev; sınanır). Gösterim: services/girisYardimci.ts (ortak bildirim).
// ============================================================================
/** Aşama 439: başarılı girişte gösterilen güvenlik uyarısı (sunucu hesaplar; adres yalnız kişinin kendisine gösterilir) */
export interface GirisUyari {
  hatali: number;
  hatalar: Array<{ t: string; ip: string }>;
  yeniAdres: boolean;
  ip: string;
}

const zamanYazi = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const bugun = new Date();
  const ayniGun = d.toDateString() === bugun.toDateString();
  const saat = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return ayniGun ? `bugün ${saat}` : `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} ${saat}`;
};

export function girisUyarisiMetni(u: GirisUyari): Array<{ tur: 'hata' | 'bilgi'; baslik: string; ayrinti: string }> {
  const out: Array<{ tur: 'hata' | 'bilgi'; baslik: string; ayrinti: string }> = [];
  const degil = 'Siz değilseniz profil menüsünden şifrenizi değiştirin.';
  if (u.hatali > 0) {
    const son = u.hatalar[0];
    const nerede = son ? `En son ${zamanYazi(son.t)}${son.ip ? `, adres ${son.ip}` : ''}. ` : '';
    out.push({ tur: 'hata', baslik: `Son girişinizden bu yana ${u.hatali} hatalı giriş denemesi`, ayrinti: `${nerede}${degil}` });
  }
  if (u.yeniAdres) out.push({ tur: 'bilgi', baslik: 'Bu ağdan ilk kez giriş yapıldı', ayrinti: `${u.ip ? `Adres ${u.ip}. ` : ''}${degil}` });
  return out;
}

