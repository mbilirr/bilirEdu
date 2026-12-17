import { supabase } from './supabase';
import { hashTcs, validTc } from './tcApi';

// ============================================================================
// Aşama 254: ÖĞRETMEN TC — yalnız geri çevrilemez parmak izi (teacher_tc, sql/254).
// TC numarası tarayıcıda yalnız geçici olarak durur; kaydedilmez, gösterilmez.
// ============================================================================

const missingMsg = "Öğretmen TC tablosu bulunamadı. Supabase SQL Editor'de sql/254_ogretmen_tc.sql dosyasını çalıştırın.";
const isMissing = (e: { message?: string; code?: string } | null) =>
  !!e && (/teacher_tc|set_teacher_tc|schema cache|does not exist/i.test(e.message || '') || ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(e.code || ''));

/** TC'nin parmak izi; geçersizse ya da servis hata verirse açıklamalı hata fırlatır. */
export async function teacherTcHash(tc: string): Promise<string> {
  const digits = validTc(tc);
  if (!digits) throw new Error('TC kimlik numarası geçersiz (11 hane, kontrol haneleri tutmalı).');
  const r = await hashTcs([digits]);
  if (!r.ok) throw new Error(r.error);
  const h = r.hashes[0];
  if (!h) throw new Error('TC kimlik numarası geçersiz.');
  return h;
}

/** Kurumda bu parmak iziyle kayıtlı öğretmen var mı? */
export async function teacherTcExists(hash: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('teacher_tc_var', { p_hash: hash });
  if (error) throw new Error(isMissing(error) ? missingMsg : error.message);
  return data === true;
}

export async function saveTeacherTc(teacherId: string, hash: string | null): Promise<void> {
  const { error } = await supabase.rpc('set_teacher_tc', { p_teacher_id: teacherId, p_hash: hash });
  if (error) throw new Error(isMissing(error) ? missingMsg : error.message);
}

/**
 * Aşama 755: öğretmenin kayıtlı TC parmak izi var mı? (yalnız yönetici okur: ttc_admin_select)
 * true / false; tablo yoksa ya da okunamazsa null (ekranda durum yazılmaz, giriş yine yapılabilir).
 */
export async function teacherTcKayitli(teacherId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('teacher_tc').select('teacher_id').eq('teacher_id', teacherId).maybeSingle();
  if (error) return null;
  return !!data;
}

/**
 * Aşama 755: Excel ile toplu öğretmen eklemede TC parmak izleri (tek istekte). Geçersiz TC için null.
 * Hata olursa açıklamalı hata fırlatır; hesaplar yine açılır, TC'ler sonra Düzenle penceresinden girilir.
 */
export async function teacherTcHashList(tcs: string[]): Promise<Array<string | null>> {
  if (!tcs.length) return [];
  const r = await hashTcs(tcs.map((t) => validTc(t) || ''));
  if (!r.ok) throw new Error(r.error);
  return r.hashes;
}
