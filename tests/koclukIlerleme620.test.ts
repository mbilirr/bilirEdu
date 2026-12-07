import { test } from 'node:test';
import assert from 'node:assert/strict';
import { koclukIlerlemeMetni, notifyKoclukIlerleme } from '../api/push.js';

// Aşama 620: koçluk öğrencisi görev yaptı / soru girdi → koçuna anlık bildirim
test('plan metni: bugünkü görev durumu, son yapılan ders, gün tamam', () => {
  assert.deepEqual(koclukIlerlemeMetni('plan', 'Ali Yılmaz', { yapilan: 3, toplam: 4, ders: 'Matematik' }), {
    title: 'Ali Yılmaz plan görevi yaptı',
    body: 'Bugünkü görevler: 3/4 yapıldı · son: Matematik.',
  });
  assert.equal(koclukIlerlemeMetni('plan', 'Ali Yılmaz', { yapilan: 4, toplam: 4, ders: 'Fen' }).title, 'Ali Yılmaz günün planını tamamladı');
  assert.equal(koclukIlerlemeMetni('plan', 'Ali', { yapilan: 0, toplam: 0, ders: 'Fen' }).body, 'Önceki günden kalan bir görevi yaptı · son: Fen.');
});
test('soru metni: bugünkü toplam ve ders ders (en çok 4)', () => {
  const r = koclukIlerlemeMetni('soru', 'Ayşe Demir', { toplam: 75, dersler: [['Matematik', 30], ['Fen', 25], ['Türkçe', 20]] });
  assert.deepEqual(r, { title: 'Ayşe Demir soru girdi', body: 'Bugün toplam 75 soru: Matematik 30 · Fen 25 · Türkçe 20.' });
});

function sahteFetch(yanit: (path: string) => unknown) {
  const yollar: string[] = [];
  const eski = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const path = String(url).split('/rest/v1/')[1] || String(url);
    yollar.push(path);
    return new Response(JSON.stringify(yanit(path) ?? []), { status: 200 });
  }) as any;
  return { yollar, geri: () => (globalThis.fetch = eski) };
}

test('koçluk öğrencisi değilse hiçbir şey okunmaz / gönderilmez', async () => {
  const f = sahteFetch(() => []);
  try {
    const r = await notifyKoclukIlerleme({ role: 'student', studentId: 's1', name: 'Ali' }, { tur: 'plan' }, 0);
    assert.equal(r.kocYok, true);
    assert.equal(f.yollar.length, 1);
    assert.match(f.yollar[0], /^kocluk_grup_uyeleri\?.*student_id=eq\.s1.*cikis_at=is\.null/);
  } finally {
    f.geri();
  }
});
test('arşivdeki grup koç sayılmaz; öğretmen çağıramaz; tür denetlenir', async () => {
  const f = sahteFetch((p) => (p.startsWith('kocluk_grup_uyeleri') ? [{ grup_id: 'g1' }] : []));
  try {
    const r = await notifyKoclukIlerleme({ role: 'student', studentId: 's1' }, { tur: 'soru' }, 0);
    assert.equal(r.kocYok, true);
    assert.match(f.yollar[1], /^kocluk_gruplari\?.*arsiv_at=is\.null/);
  } finally {
    f.geri();
  }
  await assert.rejects(() => notifyKoclukIlerleme({ role: 'teacher' }, { tur: 'plan' }, 0), /Yalnızca öğrenci/);
  await assert.rejects(() => notifyKoclukIlerleme({ role: 'student', studentId: 's1' }, { tur: 'x' }, 0), /Geçersiz tür/);
});
test('koç varsa bugünün gönderilmiş görevleri okunur ve koça yönelir', async () => {
  const f = sahteFetch((p) => {
    if (p.startsWith('kocluk_grup_uyeleri')) return [{ grup_id: 'g1' }];
    if (p.startsWith('kocluk_gruplari')) return [{ koc_id: 'koc-1' }];
    if (p.startsWith('push_log')) return [{ key: 'x' }];
    if (p.startsWith('study_plan_items')) return [];
    if (p.startsWith('students')) return [{ name: 'Ali Yılmaz' }];
    return [];
  });
  try {
    await notifyKoclukIlerleme({ role: 'student', studentId: 's1' }, { tur: 'plan' }, 0);
    const plan = f.yollar.find((y) => y.startsWith('study_plan_items'))!;
    assert.match(plan, /student_id=eq\.s1/);
    assert.match(plan, /sent_at=not\.is\.null/);
  } finally {
    f.geri();
  }
});
