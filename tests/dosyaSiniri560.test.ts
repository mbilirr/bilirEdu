// Aşama 560: kurum başına belge boyutu — dosya en küçük uygun kutuya gider, kutu yoldan bulunur
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { dosyaKovasiSec, storageBucketOf } = await import('../src/lib/dosyaKovasi');
const MB = 1024 * 1024;

test('sınır 10 MB: 10 MB ve altı 10 kutusuna, üstü reddedilir', () => {
  assert.equal(dosyaKovasiSec(5 * MB, 10), 10);
  assert.equal(dosyaKovasiSec(10 * MB, 10), 10);
  assert.equal(dosyaKovasiSec(10 * MB + 1, 10), null);
});

test('sınır 100 MB: dosya sığdığı en küçük kutuya gider', () => {
  assert.equal(dosyaKovasiSec(3 * MB, 100), 10);
  assert.equal(dosyaKovasiSec(20 * MB, 100), 25);
  assert.equal(dosyaKovasiSec(26 * MB, 100), 50);
  assert.equal(dosyaKovasiSec(99 * MB, 100), 100);
  assert.equal(dosyaKovasiSec(101 * MB, 100), null);
});

test('sınır 25 MB: 30 MB reddedilir (50 kutusuna gidemez)', () => {
  assert.equal(dosyaKovasiSec(30 * MB, 25), null);
});

test('kutu yoldan bulunur; eski yollar ve kapaklar 10 MB kutusunda', () => {
  assert.equal(storageBucketOf('odev/hw1/1733400000000-abc123-not.pdf'), 'okul-dosyalari');
  assert.equal(storageBucketOf('belge/uid/kapak/b25-1733400000000-x.webp'), 'okul-dosyalari-25');
  assert.equal(storageBucketOf('belge/uid/kapak/doc_b25.webp'), 'okul-dosyalari');
  assert.equal(storageBucketOf('teslim/hw/ogr/b100-1733400000000-abc123-video.mp4'), 'okul-dosyalari-100');
  assert.equal(storageBucketOf('belge/uid/b50-1733400000000-abc123-kitap.pdf'), 'okul-dosyalari-50');
  assert.equal(storageBucketOf('b100-klasor/1733400000000-a.pdf'), 'okul-dosyalari'); // önek yalnız dosya adında
});
