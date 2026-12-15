// Aşama 708: öğrencinin gerçek teslimi / öğretmen işareti ayrımı ve ilk teslim kuralları.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OGRETMEN_KONTROL_NOTLARI,
  ilkTeslimZamani,
  kontroldenSonraTeslim,
  ogrenciTeslimEtti,
  teslimGuncellendi,
  teslimIcerigiVar,
} from '../src/lib/odevTeslimZamani';
import { defaultCheckNote } from '../src/services/kayitKurallari';
import type { HomeworkCheckStatus, HomeworkSubmission } from '../src/types';

const t = (dk: number) => new Date(Date.UTC(2026, 11, 15, 10, 0) + dk * 60_000).toISOString();
const sub = (x: Partial<HomeworkSubmission>): HomeworkSubmission => ({
  id: 'x',
  homeworkId: 'h',
  studentId: 's',
  studentName: 'Ö',
  submittedAt: t(0),
  status: 'on_time',
  notes: '',
  ...x,
});

test('öğretmen işaretinin otomatik notları ortak listede (getirmedi dahil)', () => {
  const hepsi: HomeworkCheckStatus[] = ['yapti', 'yapmadi', 'eksik', 'izinli', 'gelmedi', 'getirmedi'];
  for (const d of hepsi) assert.ok(OGRETMEN_KONTROL_NOTLARI.has(defaultCheckNote(d)), d);
});

test('boş teslim içeriği', () => {
  assert.equal(teslimIcerigiVar('', '', []), false);
  assert.equal(teslimIcerigiVar('   ', ' ', undefined), false);
  assert.equal(teslimIcerigiVar('yaptım', '', []), true);
  assert.equal(teslimIcerigiVar('', 'https://a', []), true);
  assert.equal(teslimIcerigiVar('', '', [{ id: 'r', type: 'pdf', title: 'a', url: 'u' } as any]), true);
});

test('sunucu saati varsa ona göre: öğretmenin açtığı satır teslim sayılmaz', () => {
  assert.equal(ogrenciTeslimEtti(sub({ ogrenciTeslimAt: null, checkStatus: 'yapti', notes: 'Ödev tamamlandı' })), false);
  assert.equal(ogrenciTeslimEtti(sub({ ogrenciTeslimAt: t(0), notes: 'Ödev tamamlandı' })), true);
  assert.equal(ilkTeslimZamani(sub({ ogrenciTeslimAt: null })), undefined);
  assert.equal(ilkTeslimZamani(sub({ ogrenciTeslimAt: t(0), submittedAt: t(30) })), t(0));
});

test('SQL kurulu değilse (alan yok) eski kayıttan tahmin', () => {
  assert.equal(ogrenciTeslimEtti(sub({ notes: 'Ödev tamamlandı', checkStatus: 'yapti' })), false);
  assert.equal(ogrenciTeslimEtti(sub({ notes: 'Ödev getirilmedi', status: 'not_submitted' })), false);
  assert.equal(ogrenciTeslimEtti(sub({ notes: 'tümü çözüldü' })), true);
  assert.equal(ogrenciTeslimEtti(sub({ notes: 'Ödev tamamlandı', resources: [{ id: 'r' } as any] })), true);
  assert.equal(ogrenciTeslimEtti(sub({ notes: 'tümü çözüldü', status: 'not_submitted' })), false);
  assert.equal(ogrenciTeslimEtti(undefined), false);
  assert.equal(ilkTeslimZamani(sub({ notes: 'x', submittedAt: t(5) })), t(5));
});

test('teslim güncellendi: ilk ile son arasında bir dakikadan uzun ara', () => {
  assert.equal(teslimGuncellendi(sub({ ogrenciTeslimAt: t(0), submittedAt: t(0) })), false);
  assert.equal(teslimGuncellendi(sub({ ogrenciTeslimAt: t(0), submittedAt: t(0.5) })), false);
  assert.equal(teslimGuncellendi(sub({ ogrenciTeslimAt: t(0), submittedAt: t(90) })), true);
  assert.equal(teslimGuncellendi(sub({ submittedAt: t(90) })), false); // eski kayıt: bilinmiyor
});

test('kontrolden sonra teslim', () => {
  const temel = { checkStatus: 'yapmadi' as const, ogrenciTeslimAt: t(0), kontrolAt: t(10) };
  assert.equal(kontroldenSonraTeslim(sub({ ...temel, submittedAt: t(0) })), false);
  assert.equal(kontroldenSonraTeslim(sub({ ...temel, submittedAt: t(20) })), true);
  assert.equal(kontroldenSonraTeslim(sub({ ...temel, ogrenciTeslimAt: null, submittedAt: t(20) })), false); // öğretmen açmış
  assert.equal(kontroldenSonraTeslim(sub({ ...temel, checkStatus: undefined, submittedAt: t(20) })), false);
  assert.equal(kontroldenSonraTeslim(sub({ ...temel, kontrolAt: undefined, submittedAt: t(20) })), false);
});

test('ekran tarafı: teslim ve kontrol tek kapıdan; boş teslim gönderilmez', () => {
  const src = readFileSync(new URL('../src/services/veri/odevEtut.ts', import.meta.url), 'utf8');
  assert.match(src, /rpc\('odev_kontrol_kaydet'/);
  assert.match(src, /if \(!teslimIcerigiVar\(notes, attachmentLink, resources\)\)/);
  const portal = readFileSync(new URL('../src/components/Student/StudentPortal.tsx', import.meta.url), 'utf8');
  assert.match(portal, /teslimIcerigiVar\(submissionNotes, submissionLink, finalResources\)/);
});
