// Aşama 689 (Sistem Hızı): önceden indirilmiş bölüm parçası açılırken React beklemeye girmez (aynı karede çizilir).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lazyNamed, modulHazir } from '../src/lib/lazyLoad';

const coz = (bilesen: any) => bilesen._init(bilesen._payload); // React.lazy iç çözümleyicisi

test('689: modül önceden hazırsa React.lazy sonucu hemen verir (askıya almaz)', () => {
  const Sayfa = () => null;
  const yukle = () => Promise.resolve({ Sayfa });
  modulHazir(yukle, { Sayfa });
  const L: any = lazyNamed(yukle, 'Sayfa');
  assert.equal(coz(L), Sayfa);
});

test('689: modül hazır değilse eskisi gibi bekler, yüklenince çözülür ve hazır listesine girer', async () => {
  const Sayfa = () => null;
  let cagri = 0;
  const yukle = () => {
    cagri++;
    return Promise.resolve({ Sayfa });
  };
  const L: any = lazyNamed(yukle, 'Sayfa');
  let bekleme: any = null;
  try {
    coz(L);
  } catch (e) {
    bekleme = e;
  }
  assert.ok(bekleme && typeof bekleme.then === 'function', 'ilk açılışta askıya almalı');
  await bekleme;
  assert.equal(coz(L), Sayfa);
  assert.equal(cagri, 1);
  // aynı yükleyiciyle ikinci bileşen (ör. başka yerde aynı parça) artık beklemez
  const L2: any = lazyNamed(yukle, 'Sayfa');
  assert.equal(coz(L2), Sayfa);
  assert.equal(cagri, 1);
});

test('689: hazır modülde ad yoksa (eski sürüm) normal yükleme yoluna düşer', async () => {
  const Yeni = () => null;
  const yukle = () => Promise.resolve({ Yeni });
  modulHazir(yukle, { Baska: () => null });
  const L: any = lazyNamed(yukle, 'Yeni');
  let bekleme: any = null;
  try {
    coz(L);
  } catch (e) {
    bekleme = e;
  }
  assert.ok(bekleme);
  await bekleme;
  assert.equal(coz(L), Yeni);
});

// Kaynak denetimi: davranış tarayıcıda ölçüldü (denetim/sistem-hizi-olcum/gecis.mjs); burada kapılar korunur.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const oku = (p: string) => fs.readFileSync(path.join(kok, p), 'utf8');

test('689: önceden indirme kurumda açık bütün bölümleri kapsar, izin sıra gelince sorulur', () => {
  const app = oku('src/App.tsx');
  for (const t of ['haftam', 'akademik_takvim', 'oyunlar', 'veli_iletisim', 'talepler']) assert.match(app, new RegExp(`'${t}'[,\\]]`));
  assert.match(app, /modulHazir\(PAGE_LOADERS\[t\], m\);/);
  assert.match(app, /m\.parcaHazirla\(\)/);
  for (const [d, k] of [['StudentManagement', 'liste'], ['EtutManagement', 'takvim']])
    assert.match(oku(`src/components/Teacher/${d}.tsx`), new RegExp(`return yukle\\.${k}\\(\\)\\.then\\(\\(m\\) => modulHazir\\(yukle\\.${k}, m\\)\\);`));
  assert.match(app, /t !== 'deneme' \|\| denemeIsi\(\)/);
});

test('689: kapalı iş panelinin içi ilk açılışa kadar çizilmez', () => {
  const k = oku('src/components/Home/AnaSayfaKabuk.tsx');
  assert.match(k, /const cizildi = useEverTrue\(open\);/);
  assert.match(k, /<div className="sh-b">\{cizildi \? children : null\}<\/div>/);
});
