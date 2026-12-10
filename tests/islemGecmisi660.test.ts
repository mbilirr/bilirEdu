// Aşama 660: işlem geçmişinde yönetim kayıtlarının (öğretmen hesabı, rol, kurum ayarı) ekrandaki yazısı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// Vite'ın import.meta.env'i Node'da yok: yalnız bu testte boş nesneyle değiştirilir (supabase.ts yüklenebilsin; ağ yok)
register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function load(u, c, n) {
      const r = await n(u, c);
      if (r.source && /\\/src\\//.test(u)) r.source = String(r.source).replace(/import\\.meta\\.env/g, '({})');
      return r;
    }`)
);
const { gecmisMetni } = await import('../src/services/islemGecmisi');

const m = (tur: string, islem: string, ayrinti: Record<string, unknown>) =>
  gecmisMetni({ zaman: '', kaynak: 1, kid: 1, tur: tur as any, islem: islem as any, ogrenciId: null, ogrenciAd: '', sinifAd: '', kimAd: '', ayrinti });

test('öğretmen hesabı ekleme ve değişiklik', () => {
  assert.equal(m('kullanici', 'ekle', { kullanici_adi: 'ayse', yonetici: false }), 'Öğretmen hesabı eklendi (ayse)');
  assert.equal(
    m('kullanici', 'degistir', { degisen: { yonetici: [false, true], durum: ['approved', 'suspended'] }, gizli: ['eposta', 'giris_hesabi'] }),
    'Öğretmen hesabı değişti: kurum yöneticisi yapıldı, durum Etkin → Askıda, e-posta, giriş hesabı değişti'
  );
  assert.equal(m('kullanici', 'sil', { kullanici_adi: 'ayse' }), 'Öğretmen hesabı silindi (ayse)');
});

test('unvan, bölüm, işlem izni ve görev alanı adlarıyla yazılır', () => {
  assert.equal(m('rol', 'ekle', { ne: 'unvan', rol: 'mudur_yardimcisi' }), 'Unvan verildi: Müdür Yardımcısı');
  assert.equal(m('rol', 'sil', { ne: 'unvan', rol: 'rehberlik' }), 'Unvan kaldırıldı: Rehberlik');
  assert.equal(
    m('rol', 'degistir', { ne: 'bolum', acilan: ['deneme', 'izin:duyuru'], kapanan: ['messages'], varsayilan: [] }),
    'Bölüm ve izinler değişti: açıldı: Deneme Analizi, Veli / öğrenci duyurusu · kapatıldı: Mesajlar'
  );
  assert.equal(m('rol', 'degistir', { ne: 'gorev_alani', acilan: [], kapanan: ['sinav'] }), 'Görev alanı değişti: kapatıldı: Sınav');
});

test('kurum ayarı ve giriş güvenliği', () => {
  assert.equal(
    m('ayar', 'degistir', { ne: 'kurum', degisen: { bolum: { etut: [true, false] }, rol_yetkileri: [true, false] }, diger: ['logo'] }),
    'Kurum ayarı değişti: Etütler kapalı, rol yetkileri kapalı, logo değişti'
  );
  assert.equal(m('ayar', 'degistir', { ne: 'giris_guvenligi', degisen: { sms: [true, false], bildirim: [true, true] } }), "Giriş güvenliği: kilit SMS'i kapalı");
});

test('eski türlerin yazısı değişmedi', () => {
  assert.equal(m('ogrenci', 'ekle', { numara: '12' }), 'Öğrenci eklendi (no 12)');
  assert.equal(m('sifre', 'gor', { ne: 'iki_adim' }), 'İki adımlı doğrulama sıfırlandı (kod uygulaması kaydı silindi)');
});
