// Aşama 676: pdf.js 4.10 (legacy derleme) aynı API ile metin okur; kitapcik.ts'in yüklediği yol Node'da da çözülür
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jsPDF } from 'jspdf';

test('pdf.js 4.10 legacy: sürüm ve sayfa metni', async () => {
  const lib: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  assert.match(String(lib.version), /^4\.10\./);
  const d = new jsPDF();
  d.text('Deneme 1 - Soru 12', 20, 20);
  d.addPage();
  d.text('Kitapcik B', 20, 20);
  const veri = new Uint8Array(d.output('arraybuffer'));
  const doc = await lib.getDocument({ data: veri, isEvalSupported: false, disableWorker: true }).promise;
  assert.equal(doc.numPages, 2);
  const metin = async (n: number) => ((await (await doc.getPage(n)).getTextContent()).items as any[]).map((i) => i.str).join('');
  assert.equal(await metin(1), 'Deneme 1 - Soru 12');
  assert.equal(await metin(2), 'Kitapcik B');
  const vp = (await doc.getPage(1)).getViewport({ scale: 1 });
  assert.ok(vp.width > 500 && vp.height > 800);
  await doc.destroy();
});
