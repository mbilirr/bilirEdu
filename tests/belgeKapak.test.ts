// Aşama 450: kapak yolu yükleyenin klasöründe ve belgeye özgü (SQL belge_kapak_kaydet aynı kuralı denetler)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kapakYolu } from '../src/lib/belgeKapak';

test('kapak yolu kullanıcının kapak klasöründe, güvenli adla', () => {
  const uid = 'a0000000-0000-0000-0000-00000000000a';
  assert.equal(kapakYolu(uid, 'doc-123-ab', new Blob([], { type: 'image/webp' })), `belge/${uid}/kapak/doc-123-ab.webp`);
  assert.equal(kapakYolu(uid, '../x y', new Blob([], { type: 'image/jpeg' })), `belge/${uid}/kapak/_x_y.jpg`);
  assert.ok(!kapakYolu(uid, '../../a', new Blob([])).includes('..'));
});
