// Aşama 716: ödev silme — dosyalar kayıttan önce silinmez (B9-01), etki özeti (B9-02), Silinenler (B9-03),
// tek mesaj (B9-04), cihaz listesi kısalır (B9-05); sunucu 30 gün sonra temizler
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { storageBucketOf } from '../src/lib/dosyaKovasi';

const oku = (p: string) => readFileSync(p, 'utf8');

test('silmede dosya silme kayıt silindikten sonra (ya da hiç: Silinenler)', () => {
  const s = oku('src/services/veri/odevEtut.ts');
  const bas = s.indexOf('public async deleteHomework(');
  const govde = s.slice(bas, s.indexOf('// --- SUBMISSIONS ---', bas));
  const kayit = govde.indexOf("deleteRowsVerified('homeworks'");
  const dosya = govde.indexOf('removeStoredFiles(');
  assert.ok(kayit > 0 && dosya > kayit, 'dosya silme kayıttan sonra olmalı');
  assert.ok(govde.includes('silinenlerVar()'));
  assert.ok(!/\[deleteHomework\]/.test(govde), 'teknik metin kullanıcıya gitmez');
});

test('sunucu temizliği depo kutusunu istemciyle aynı kuralla bulur', () => {
  const m = oku('api/mail.js');
  const re = /const depoKovasi = \(yol\) => \{\s*const m = \/(.+?)\/\.exec/.exec(m);
  assert.ok(re, 'depoKovasi bulunamadı');
  const kural = new RegExp(re![1].replace(/\\\\/g, '\\'));
  const kova = (yol: string) => {
    const x = kural.exec(yol.slice(yol.lastIndexOf('/') + 1));
    return x ? `okul-dosyalari-${x[1]}` : 'okul-dosyalari';
  };
  for (const y of ['k1/odev/a.pdf', 'k1/odev/b25-1734260000000-a.pdf', 'x/b100-1734260000000-film.mp4', 'x/b50-123-a.pdf'])
    assert.equal(kova(y), storageBucketOf(y), y);
  assert.match(m, /const ct = await odevCopTemizle\(cronDeadline\)/);
});

test('silme penceresi etkiyi ve geri alma süresini söyler', () => {
  const s = oku('src/components/Teacher/odevler/SilmeVeTeslimPencereleri.tsx');
  assert.match(s, /Birlikte silinecek: /);
  assert.match(s, /30 gün Silinenler\\'de durur/);
  assert.match(s, /if \(!err\?\.gosterildi\) showSaveError/);
});
