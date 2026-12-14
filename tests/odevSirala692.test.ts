// Aşama 692 (Sistem Hızı): ödev öğrencileri tek Türkçe sıralayıcıyla sıralanır; sıra localeCompare(x, 'tr') ile birebir aynı.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { odevOgrencileri } from '../src/lib/odevDurum';

const adlar = ['Şule', 'Selin', 'Çağrı', 'Cem', 'İpek', 'Irmak', 'ılgın', 'ıIşık', 'Öykü', 'Ozan', 'Ümit', 'Uğur', 'Ğ', 'Gül', 'ali', 'Ali', 'Âdem', 'Zeynep', 'z', 'Ece 2', 'Ece 10', ''];
const siniflar = [
  { id: 'c2', name: '8-Ş' },
  { id: 'c1', name: '8-C' },
  { id: 'c3', name: '8-Ç' },
] as any[];
const ogrenciler = adlar.flatMap((ad, i) => ['c1', 'c2', 'c3', 'yok'].map((c) => ({ id: `s${i}${c}`, name: ad, classId: c }))) as any[];

test('692: sıra, eski localeCompare(…, "tr") sırasıyla birebir aynı', () => {
  const sira = new Map(siniflar.map((c, i) => [c.id, i]));
  const ad = new Map(siniflar.map((c) => [c.id, c.name]));
  const beklenen = [...ogrenciler].sort(
    (a, b) =>
      (sira.get(a.classId) ?? 1e6) - (sira.get(b.classId) ?? 1e6) ||
      (ad.get(a.classId) || '').localeCompare(ad.get(b.classId) || '', 'tr') ||
      a.name.localeCompare(b.name, 'tr')
  );
  const hw = { id: 'h', assignedTo: ogrenciler.map((s) => s.id) } as any;
  assert.deepEqual(odevOgrencileri(hw, ogrenciler, siniflar).map((s) => s.id), beklenen.map((s) => s.id));
});

test('692: sınıfa verilen ödevde yalnız o sınıflar, sınıf sırasıyla', () => {
  const hw = { id: 'h', targetClassIds: ['c3', 'c2'] } as any;
  const l = odevOgrencileri(hw, ogrenciler, siniflar);
  assert.ok(l.every((s) => s.classId === 'c2' || s.classId === 'c3'));
  assert.equal(l[0].classId, 'c2');
});
