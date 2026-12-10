// Aşama 656: öğretmen takvim aboneliği (iCal)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dersIcalMetni } from '../api/mail.js';

const oku = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('takvim metni: Türkiye saati UTC+3, kaçış, vekil işareti, bozuk satır atlanır', () => {
  const s = dersIcalMetni(
    {
      kurum: 'Deneme, Okulu',
      dersler: [
        { tarih: '2026-12-14', sira: 1, bas: '08:30', bit: '09:10', sinif: '8/A', ders: 'Matematik', class_id: '8A', vekil: false },
        { tarih: '2026-12-16', sira: 2, bas: '09:20', bit: '10:00', sinif: '8/B', ders: 'Fen', class_id: '8B', vekil: true },
        { tarih: 'x', sira: 3, bas: '1', bit: '2' },
      ],
    },
    new Date('2026-12-09T00:00:00Z')
  );
  assert.match(s, /DTSTART:20261214T053000Z\r\nDTEND:20261214T061000Z/);
  assert.match(s, /SUMMARY:2\. ders · 8\/B · Fen \(vekil\)/);
  assert.match(s, /LOCATION:Deneme\\, Okulu/);
  assert.equal((s.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.ok(s.endsWith('END:VCALENDAR\r\n'));
});

test('girişsiz adres yalnız 64 karakterlik anahtarla; dondurulmuş kurumda kapalı', () => {
  const m = oku('api/mail.js');
  assert.match(m, /if \(!\/\^\[0-9a-f\]\{64\}\$\/\.test\(anahtar\)\) return res\.status\(404\)/);
  assert.match(m, /rpc\/ders_ical_takvim', \{ token: 'service'/);
  assert.match(m, /kurumDondurulmus\(okuServis, t\.kurum_id\)\) return res\.status\(410\)/);
});

test('yalnız öğretmen bölümünde', () => {
  assert.match(oku('src/components/Teacher/DerslerSayfasi.tsx'), /<DersProgramim \/>\n[^\n]*\n\s*<TakvimAboneligi \/>/);
  assert.doesNotMatch(oku('src/components/Student/StudentPortal.tsx'), /TakvimAboneligi/);
});
