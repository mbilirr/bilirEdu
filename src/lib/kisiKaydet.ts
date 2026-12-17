// =============================================================================
// Aşama 757: ÖĞRETMEN EK BİLGİLERİ TEK SEFERDE (sql/757 kisi_ogretmen_kaydet)
// Telefon / doğum tarihi, TC parmak izi, unvan ve kademe tek veritabanı işleminde yazılır: biri hata verirse hiçbiri
// yazılmaz (eskiden parça parça yazılıyor, biri düşünce kayıt yarım kalıyordu). Yetki kuralları aynı işlevlerde.
// 757 SQL'i henüz kurulmadıysa eski yol (dört ayrı çağrı) kullanılır; ekran bozulmaz.
// =============================================================================
import { supabase } from './supabase';
import { saveTeacherContact, teacherContactOnbellegeYaz, type TeacherContact } from './teacherContacts';
import { saveTeacherTc } from './teacherTc';
import { rollerKaydedildiBildir, saveTeacherRoles, type TeacherRole } from './teacherRoles';
import { saveTeacherGrades, type TeacherGrades } from './teacherGrades';

export interface OgretmenEkBilgi {
  /** Verilirse telefon ve doğum tarihi yazılır (boş = siler) */
  iletisim?: TeacherContact;
  /** 'yaz' (hash zorunlu) / 'sil'; verilmezse TC'ye dokunulmaz */
  tc?: { islem: 'yaz'; hash: string } | { islem: 'sil' };
  /** Verilirse unvanlar bu liste olur */
  roller?: TeacherRole[];
  /** Verilirse kademeler bu olur (eski yolda auth kimliği gerekir) */
  kademe?: { sel: TeacherGrades; authId: string | null | undefined };
}

/** Yazılacak bir şey var mı? */
export const ekBilgiVar = (b: OgretmenEkBilgi) => !!(b.iletisim || b.tc || b.roller || b.kademe);

const islevYok = (e: { message?: string; code?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /kisi_ogretmen_kaydet/.test(e.message || ''));

/** Saf: RPC parametreleri (sınamada da kullanılır) */
export function ekBilgiParametreleri(teacherId: string, b: OgretmenEkBilgi): Record<string, unknown> {
  return {
    p_teacher_id: teacherId,
    p_iletisim: !!b.iletisim,
    p_phone: b.iletisim ? b.iletisim.phone || null : null,
    p_birth_date: b.iletisim ? b.iletisim.birthDate || null : null,
    p_tc_islem: b.tc ? b.tc.islem : null,
    p_tc_hash: b.tc && b.tc.islem === 'yaz' ? b.tc.hash : null,
    p_roller: b.roller ?? null,
    p_kademeler: b.kademe ? b.kademe.sel.grades : null,
    p_tum_kademe: b.kademe ? b.kademe.sel.all : null,
  };
}

/** Eski yol (757 SQL'i yoksa): aynı sırayla tek tek; ilk hatada durur */
async function eskiYol(teacherId: string, b: OgretmenEkBilgi): Promise<void> {
  if (b.iletisim) await saveTeacherContact(teacherId, b.iletisim);
  if (b.tc) await saveTeacherTc(teacherId, b.tc.islem === 'yaz' ? b.tc.hash : null);
  if (b.roller) await saveTeacherRoles(teacherId, b.roller);
  if (b.kademe) {
    if (!b.kademe.authId) throw new Error('Öğretmenin giriş hesabı bulunamadı; kademe verilemedi.');
    await saveTeacherGrades(b.kademe.authId, b.kademe.sel);
  }
}

/** Ek bilgileri yazar; hata olursa açıklamalı hata fırlatır (757 kuruluysa hiçbir parça yazılmamıştır). */
export async function ogretmenEkBilgiKaydet(teacherId: string, b: OgretmenEkBilgi): Promise<{ tekIslem: boolean }> {
  if (!ekBilgiVar(b)) return { tekIslem: true };
  const { data, error } = await supabase.rpc('kisi_ogretmen_kaydet', ekBilgiParametreleri(teacherId, b));
  if (error) {
    if (islevYok(error)) {
      await eskiYol(teacherId, b);
      return { tekIslem: false };
    }
    throw new Error(error.message || 'Bilgiler kaydedilemedi.');
  }
  if (b.iletisim) teacherContactOnbellegeYaz(teacherId, b.iletisim);
  if (b.roller) {
    const d = (data || {}) as { roller?: TeacherRole[] };
    rollerKaydedildiBildir(teacherId, Array.isArray(d.roller) ? d.roller : b.roller);
  }
  return { tekIslem: true };
}
