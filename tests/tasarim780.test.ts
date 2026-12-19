import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Aşama 780: eski elle yazılmış "Yükleniyor…" yazıları ortak görünüme; etüt silme hatasında teknik metin yok
const oku = (f: string) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

test('sayfa/blok yükleniyor gösterimleri ortak Yukleniyor bileşeninde', () => {
  for (const f of ['components/Student/StudentPortal.tsx', 'components/Common/HomeworkResourceViewer.tsx', 'components/Teacher/DerslerSayfasi.tsx', 'components/Teacher/odevler/SilinenOdevler.tsx', 'components/Teacher/etutler/EtutlerUst.tsx']) {
    const s = oku(f);
    assert.match(s, /import \{[^}]*\bYukleniyor\b[^}]*\} from '[./]+ui\/Durum'/, f);
    assert.doesNotMatch(s, />Yükleniyor…<\/(p|div)>/, f);
  }
  assert.doesNotMatch(oku('components/Teacher/ExcelClassUploadModal.tsx'), /Yükleniyor\.\.\./);
});

test('etüt silinemezse sunucu metni gösterilmez, mesaj bir kez', () => {
  const s = oku('services/veri/odevEtut.ts');
  assert.match(s, /err\?\.code === '42501' \? 'Bu etüdü silme yetkiniz yok\.'/);
  assert.doesNotMatch(s, /err\?\.message \|\|\n\s*\(err\?\.code === '42501'/);
  assert.match(oku('components/Teacher/etutler/useEtutYonetimi.tsx'), /if \(!err\?\.gosterildi\) setMailNotice/);
});
