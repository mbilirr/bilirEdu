// Aşama 731: üstteki format değişince önceki formatı izleyen dosyalar o formata bağlanır (dosya yanındaki seçim kalıcı)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formataBagla, OTO, type TxtSrc } from '../src/components/Deneme/sihirbaz/ortak';

const dosyalar: TxtSrc[] = [
  { name: 'SÖZEL.txt', text: 'x', fmt: '' }, // üstteki formatı izliyor
  { name: 'SAYISAL.txt', text: 'x', fmt: 'fmt-sayisal' }, // kendi formatı
  { name: 'OTO.txt', text: 'x', fmt: OTO }, // FMT'siz okuma
  { name: 'TASLAK.txt', fmt: '__kayit', rows: [] }, // taslaktan gelen satırlar
  { name: 'TASLAK2.txt', fmt: '', rows: [] },
];

test('üstteki formatı izleyen dosya önceki kayıtlı formata bağlanır', () => {
  const s = formataBagla(dosyalar, 'fmt-sozel');
  assert.equal(s[0].fmt, 'fmt-sozel');
  assert.equal(s[1].fmt, 'fmt-sayisal', 'kendi formatı olan dosyaya dokunulmaz');
  assert.equal(s[2].fmt, OTO);
  assert.equal(s[3].fmt, '__kayit');
  assert.equal(s[4].fmt, '', 'taslak satırları ayrıca korunur');
});

test('kaydedilmemiş düzenleme varken (format kimliği yok) dosyalar aynen kalır', () => {
  assert.equal(formataBagla(dosyalar, ''), dosyalar);
});
