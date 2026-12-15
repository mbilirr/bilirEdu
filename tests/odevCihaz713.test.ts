// Aşama 713: ödevde cihaz uyumu — son teslim İstanbul saatiyle tek okuma (B12), takvim dosyası (B10-04), HEIC (B7-01)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { istanbulTarih, sonTeslimMs, sonTeslimGecti, gunFarki, istanbulGunu, sonTeslimYazisi } from '../src/lib/sonTeslim';
import { heicMi } from '../src/lib/heicCevir';

test('yalnız gün yazılı son teslim o gün 23:59 İstanbul', () => {
  assert.equal(istanbulTarih('2026-12-15')!.toISOString(), '2026-12-15T20:59:59.999Z');
});

test('saatli son teslim cihazın saat diliminden bağımsız İstanbul duvar saati', () => {
  assert.equal(istanbulTarih('2026-12-15T18:00')!.toISOString(), '2026-12-15T15:00:00.000Z');
  assert.equal(istanbulTarih('2026-12-15 18:00:30')!.toISOString(), '2026-12-15T15:00:30.000Z');
  assert.equal(istanbulTarih('2026-12-15T18:00:00Z')!.toISOString(), '2026-12-15T18:00:00.000Z');
  assert.equal(istanbulTarih('2026-12-15T18:00:00+00:00')!.toISOString(), '2026-12-15T18:00:00.000Z');
});

test('boş / bozuk son teslim gecikmiş sayılmaz', () => {
  assert.equal(istanbulTarih(''), null);
  assert.equal(istanbulTarih('yarın'), null);
  assert.ok(Number.isNaN(sonTeslimMs(undefined)));
  assert.equal(sonTeslimGecti(''), false);
});

test('gecikme sınırı İstanbul saatine göre', () => {
  const due = '2026-12-15T18:00';
  assert.equal(sonTeslimGecti(due, Date.parse('2026-12-15T14:59:59Z')), false);
  // Aşama 717 (B12-05): 18:00 son teslimi 18:00:59.999'a kadar sürer
  assert.equal(sonTeslimGecti(due, Date.parse('2026-12-15T15:00:59Z')), false);
  assert.equal(sonTeslimGecti(due, Date.parse('2026-12-15T15:01:00Z')), true);
});

test('gün farkı ve İstanbul günü gece yarısında doğru', () => {
  // UTC 22:30 = İstanbul ertesi gün 01:30
  assert.equal(istanbulGunu(new Date('2026-12-15T22:30:00Z')), '2026-12-16');
  assert.equal(gunFarki(new Date('2026-12-15T22:30:00Z'), istanbulTarih('2026-12-17')!), 1);
  assert.equal(gunFarki(new Date('2026-12-15T10:00:00Z'), istanbulTarih('2026-12-15')!), 0);
});

test('son teslim yazısı İstanbul saatini gösterir', () => {
  assert.match(sonTeslimYazisi('2026-12-15T18:00', { hour: '2-digit', minute: '2-digit' }), /18:00/);
  assert.equal(sonTeslimYazisi('', { day: 'numeric' }), '');
});

test('HEIC tanıma', () => {
  assert.equal(heicMi({ type: 'image/heic', name: 'a' } as File), true);
  assert.equal(heicMi({ type: '', name: 'IMG_1.HEIF' } as File), true);
  assert.equal(heicMi({ type: 'image/jpeg', name: 'a.jpg' } as File), false);
});

test('ekranlar son teslimi cihaz saatiyle okumuyor', () => {
  const dosyalar = [
    'src/components/Student/StudentPortal.tsx',
    'src/components/Teacher/odevler/OdevKontrol.tsx',
    'src/lib/calendar.ts',
  ];
  for (const d of dosyalar) {
    const s = readFileSync(d, 'utf8');
    assert.ok(!/T18:00:00`/.test(s), d + ' eski takvim saati');
    assert.ok(!/new Date\(hw\.dueDate\)/.test(s), d + ' cihaz saatiyle okuma');
  }
  assert.ok(!/due_date \|\| new Date\(\)/.test(readFileSync('src/services/veri/bulutDepo.ts', 'utf8')));
});
