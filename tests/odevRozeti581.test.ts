import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeworkStateFor, odevRozeti } from '../src/components/Student/StudentHomeUtils';

// Aşama 581: Ödevlerim rozeti ana sayfayla aynı kuraldan; öğretmen işareti ve yerel son gün dahil.
const hw = (dueDate: string) => ({ id: 'h1', title: 'Ödev', subject: 'Fen', dueDate } as any);
const sub = (x: Record<string, unknown>) => ({ id: 'sb', homeworkId: 'h1', studentId: 's1', ...x } as any);
const yerel = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h, 0, 0).getTime();

test('son gün sabahı: ana sayfa açık sayar, rozet "gecikti" demez', () => {
  const now = yerel(2026, 12, 10, 9);
  assert.equal(homeworkStateFor(hw('2026-12-10'), undefined, now), 'open');
  assert.notEqual(odevRozeti(hw('2026-12-10'), undefined, now).label, 'Teslim Edilmedi (Gecikti)');
  assert.equal(odevRozeti(hw('2026-12-10'), undefined, yerel(2026, 12, 11, 9)).label, 'Teslim Edilmedi (Gecikti)');
});

test('öğretmen işareti rozete yansır', () => {
  const now = yerel(2026, 12, 12, 9);
  assert.equal(odevRozeti(hw('2026-12-10'), sub({ status: 'on_time', checkStatus: 'izinli' }), now).label, 'İzinli');
  assert.equal(odevRozeti(hw('2026-12-10'), sub({ status: 'on_time', checkStatus: 'yapmadi' }), now).label, 'Yapılmadı');
  assert.equal(odevRozeti(hw('2026-12-10'), sub({ checkStatus: 'yapti' }), now).label, 'Tamamlandı');
  assert.equal(odevRozeti(hw('2026-12-10'), sub({ status: 'late', notes: 'yaptım' }), now).label, 'Gecikmeli Teslim');
  assert.equal(odevRozeti(hw('2026-12-10'), sub({ status: 'late' }), now).label, 'Teslim Edilmedi (Gecikti)'); // Aşama 709: boş teslim sayılmaz
});
