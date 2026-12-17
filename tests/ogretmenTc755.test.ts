// Aşama 755: Excel ile öğretmen yüklemede TC sütunu okunur (eskiden hiç okunmuyordu); TC'nin kendisi saklanmaz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTeacherMatrix } from '../src/lib/teacherImport';

const NOW = new Date(2026, 11, 17);
const BASLIK = ['ADI SOYADI', 'TC', 'BRANŞ', 'DOĞUM TARİHİ', 'TELEFON NO', 'MAİL ADRESİ'];

test('geçerli TC satıra yazılır, sayı olarak gelen hücre de okunur', () => {
  const { rows } = parseTeacherMatrix(
    [BASLIK, ['Ayşe Demir', '10000000146', 'Matematik', '15.03.1985', '05321234567', ''], ['Ali Kaya', 12345678950, 'Fen', '', '', '']],
    [],
    NOW
  );
  assert.equal(rows[0].tc, '10000000146');
  assert.equal(rows[1].tc, '12345678950');
  assert.equal(rows[0].error, undefined);
});

test('geçersiz TC satırı engellemez, uyarı verir ve TC yazılmaz', () => {
  const { rows } = parseTeacherMatrix([BASLIK, ['Ayşe Demir', '12345678901', 'Matematik', '', '05321234567', '']], [], NOW);
  assert.equal(rows[0].error, undefined);
  assert.equal(rows[0].tc, '');
  assert.match(rows[0].warning || '', /TC geçersiz/);
});

test('dosyada aynı TC iki kez varsa ikinci satır atlanır', () => {
  const { rows } = parseTeacherMatrix(
    [BASLIK, ['Ayşe Demir', '10000000146', '', '', '', ''], ['Ali Kaya', '10000000146', '', '', '', '']],
    [],
    NOW
  );
  assert.equal(rows[0].error, undefined);
  assert.equal(rows[1].error, 'Dosyada aynı TC iki kez var');
});

test('"T.C. Kimlik No" başlığı da tanınır; TC sütunu yoksa tc boş', () => {
  const a = parseTeacherMatrix([['Ad Soyad', 'T.C. Kimlik No'], ['Ayşe Demir', '10000000146']], [], NOW);
  assert.equal(a.rows[0].tc, '10000000146');
  const b = parseTeacherMatrix([['Ad Soyad', 'Branş'], ['Ayşe Demir', 'Matematik']], [], NOW);
  assert.equal(b.rows[0].tc, '');
  assert.equal(b.rows[0].branch, 'Matematik');
});
