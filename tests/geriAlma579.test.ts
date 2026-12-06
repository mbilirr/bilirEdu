import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geriAlYalnizDokunulan } from '../src/services/listeBirlestirme';

// Aşama 579: başarısız yazmada yalnız o işlemin dokunduğu kayıt geri alınır; arada canlı gelen kayıt kalır.
const k = (id: string, ad = id) => ({ id, ad });

test('eklenen kayıt geri alınır, yazma sürerken gelen başka kayıt ekranda kalır', () => {
  const once = [k('a'), k('b')];
  const yazarken = [k('a'), k('b'), k('yeni')]; // bu işlem 'yeni'yi ekledi
  const simdi = [...yazarken, k('canli')]; // yazma sürerken başka öğretmenin kaydı geldi
  assert.deepEqual(geriAlYalnizDokunulan(simdi, once, yazarken)?.map((x) => x.id), ['a', 'b', 'canli']);
});

test('silinen kayıt geri gelir, değiştirilen kayıt eski hâline döner, öteki değişiklikler korunur', () => {
  const once = [k('a'), k('b', 'eski'), k('c')];
  const yazarken = [k('a'), k('b', 'yeni')]; // 'c' silindi, 'b' değiştirildi
  const simdi = [k('a', 'a-canli'), k('b', 'yeni')]; // 'a' başka yerden güncellendi
  const s = geriAlYalnizDokunulan(simdi, once, yazarken)!;
  assert.deepEqual(s.map((x) => `${x.id}:${x.ad}`), ['a:a-canli', 'b:eski', 'c:c']);
});
