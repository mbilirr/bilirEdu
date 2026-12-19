// ============================================================================
// Aşama 781: SAHTE VERİ SUNUCUSU (yalnız erişilebilirlik denetimi için; yalnız 127.0.0.1)
// supabase/schema.sql'deki her tablo için UYDURMA satır üretir; gerçek kişi / kurum verisi yok, canlıya bağlantı yok.
// Supabase REST'in sayfaların okuduğu kadarını taklit eder (select süzgeçleri, rpc my_kurum*, auth). Yazma istekleri yok sayılır.
// Rol /__rol?r=<rol> ile değişir (ogretmen, kurum, sistem, mudur, mudur_yrd, rehberlik, olcme, etut, ogrenci).
// Kullanım: node scripts/erisilebilirlik/sahte-sunucu.mjs [şema yolu]   (port: SAHTE_PORT, varsayılan 54321)
// ============================================================================
import http from 'node:http'; import fs from 'node:fs';
const PORT = Number(process.env.SAHTE_PORT) || 54321; const SEMA = fs.readFileSync(process.argv[2] || new URL('../../supabase/schema.sql', import.meta.url), 'utf8');
const uid = '00000000-0000-4000-8000-000000000001'; const suid = '00000000-0000-4000-8000-000000000002';
const ADLAR = ['Ali Yılmaz','Ayşe Demir','Mehmet Kaya','Zeynep Çelik','Can Şahin','Elif Öztürk','Burak Aydın','Selin Arslan','Emre Doğan','Defne Koç','Kerem Aksoy','Nisa Kurt','Mustafakemal Uzunhasanoğlu','İrem Şimşek','Ömer Güler','Ece Yıldız'];
const SIN = [['c1','8/A',8],['c2','8/B',8],['c3','7/A',7],['c4','6/A',6],['c5','5/A',5]];
const DERS = ['Matematik','Türkçe','Fen Bilimleri','Sosyal Bilgiler','İngilizce','Din Kültürü'];
const gun = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const ts = (n) => new Date(Date.now() + n * 864e5).toISOString();
// şema ayrıştırma
const tablolar = {};
for (const m of SEMA.matchAll(/CREATE TABLE public\.(\w+) \(([\s\S]*?)\n\);/g)) {
  const cols = []; for (const l of m[2].split('\n')) { const x = /^\s+(\w+) ([a-z][a-z ]*?(?:\[\])?)(?: |,|$)/.exec(l); if (x && !/^CONSTRAINT$/i.test(x[1])) cols.push([x[1], x[2].trim()]); }
  tablolar[m[1]] = cols;
}
const deger = (t, c, i) => {
  if (c === 'id') return t.endsWith('s') && ['students','classes','teachers'].includes(t) ? null : `${t.slice(0,3)}-${String(i).padStart(4,'0')}`;
  if (/kurum_id/.test(c)) return 'k1';
  if (/class_id$/.test(c)) return SIN[i % SIN.length][0];
  if (/class_name$/.test(c)) return SIN[i % SIN.length][1];
  if (/student_id$/.test(c)) return 's' + (i % 60);
  if (/teacher_id$|created_by$|owner_id$/.test(c)) return 't1';
  if (/^(name|ad|title|baslik)$/.test(c)) return `${t.replace(/_/g,' ')} ${i + 1}`;
  if (/subject|ders$/.test(c)) return DERS[i % DERS.length];
  if (/(_at|_tarih)$|^date$|tarih/.test(c)) return /_at$/.test(c) ? ts(-(i % 20)) : gun((i % 20) - 10);
  return undefined;
};
const tip = (ty, i) => /int|numeric|real|double/.test(ty) ? (i * 7) % 30 : /bool/.test(ty) ? i % 3 !== 0 : /jsonb|json/.test(ty) ? (/\[\]/.test(ty) ? [] : {}) : /\[\]/.test(ty) ? [] : /uuid/.test(ty) ? `00000000-0000-4000-8000-${String(1000 + i).padStart(12,'0')}` : /timestamp/.test(ty) ? ts(-(i % 20)) : /date/.test(ty) ? gun((i % 20) - 10) : /^text|character/.test(ty) ? `örnek ${i + 1}` : null;
const veri = {};
const uret = (t, n) => Array.from({ length: n }, (_, i) => Object.fromEntries((tablolar[t] || []).map(([c, ty]) => { const d = deger(t, c, i); return [c, d === undefined ? tip(ty, i) : d]; })));
for (const t of Object.keys(tablolar)) veri[t] = uret(t, 12);
// tutarlı ana tablolar
veri.classes = SIN.map(([id, name, g]) => ({ ...uret('classes', 1)[0], id, name, kurum_id: 'k1', school_level: 'Ortaokul', grade_level: String(g), branch: name.split('/')[1], academic_year: '2026-2027', created_teacher_id: 't1', updated_at: ts(-30) }));
const T = (id, name, branch, au) => ({ ...uret('teachers', 1)[0], id, auth_user_id: au, name, username: name.split(' ')[0].toLowerCase(), email: '', branch, role: 'teacher', status: 'approved', is_admin: false, kurum_id: 'k1', avatar: null, created_at: ts(-90), updated_at: ts(-30) });
veri.teachers = [T('t1','Deneme Öğretmen','Matematik',uid), ...DERS.slice(1).map((d, i) => T('t' + (i + 2), ADLAR[i + 8], d, null))];
veri.students = Array.from({ length: 60 }, (_, i) => ({ ...uret('students', 1)[0], id: 's' + i, name: ADLAR[i % ADLAR.length] + (i >= 16 ? ' ' + (i + 1) : ''), student_number: String(100 + i), class_id: SIN[i % 5][0], class_name: SIN[i % 5][1], email: null, phone: null, avatar: null, registered_at: ts(-90), auth_user_id: i === 4 ? suid : null, status: 'active', kurum_id: 'k1', parents: [], gender: i % 2 ? 'K' : 'E', updated_at: ts(-20) }));
veri.student_contacts = veri.students.map((s) => ({ id: s.id, email: '', phone: '', parents: [], birth_date: null, updated_at: ts(-20) }));
veri.question_logs = []; veri.students.forEach((s, i) => { for (let d = 0; d < 8; d++) { if ((i + d) % 4 === 3) continue; const q = 20 + ((i * 7 + d * 13) % 50); veri.question_logs.push({ id: `l${i}_${d}`, student_id: s.id, student_name: s.name, class_id: s.class_id, class_name: s.class_name, date: gun(-d), entries: [{ subject: 'Matematik', questionCount: q, correctCount: q - 6, wrongCount: 4, emptyCount: 2 }, { subject: 'Türkçe', questionCount: 15, correctCount: 12, wrongCount: 2, emptyCount: 1 }], total_questions: q + 15, total_correct: q + 6, total_wrong: 6, total_empty: 3, notes: '', created_at: gun(-d) + 'T10:00:00Z', updated_at: gun(-d) + 'T10:00:00Z' }); } });
let ROL = { ad: 'ogretmen' };
const MOD = { homework: true, etut: true, grades: true, messages: true, questions: true, archive: true, deneme: true, manage_students: true, manage_teachers: true, akademik_takvim: true, oyun: true, veli_iletisim: true, talep: true, bursluluk: true, kocluk: true, haftam: true, veli: true };
const kurum = () => {
  const r = ROL.ad; const roller = { mudur: ['mudur'], mudur_yrd: ['mudur_yardimcisi'], rehberlik: ['rehberlik'], olcme: ['olcme_degerlendirme'], etut: ['etut_ogretmeni'], ogretmen: ['ogretmen'], kurum: [], sistem: [] }[r] || [];
  return { kurum_id: r === 'sistem' ? null : 'k1', kurum_name: 'Örnek Ortaokulu', head: r === 'sistem', kurum_admin: r === 'kurum', modules: MOD, sections: { allow: [], deny: [] }, roles: roller, roles_enabled: !['kurum', 'sistem'].includes(r), role_settings: {}, kurum_tur: 'kurum', has_mail: true, granted_class_ids: SIN.map((s) => s[0]) };
};
const filtre = (rows, u) => { for (const [k, v] of u.searchParams) { if (['select','order','limit','offset','on_conflict','columns'].includes(k)) continue;
  const m = /^(not\.)?(eq|in|is|gte|lte|gt|lt|neq|ilike|like|cs|ov)\.(.*)$/.exec(v); if (!m) continue; const [, neg, op, raw] = m;
  rows = rows.filter((row) => { const x = row[k]; const sx = x == null ? null : String(x); let ok = true;
    if (op === 'eq') ok = sx === raw; else if (op === 'neq') ok = sx !== raw; else if (op === 'in') ok = raw.replace(/^\(|\)$/g, '').split(',').map((y) => y.replace(/^"|"$/g, '')).includes(sx); else if (op === 'is') ok = raw === 'null' ? x == null : String(x) === raw; else if (op === 'gte') ok = sx >= raw; else if (op === 'lte') ok = sx <= raw; else if (op === 'gt') ok = sx > raw; else if (op === 'lt') ok = sx < raw;
    return neg ? !ok : ok; }); }
  const off = +u.searchParams.get('offset') || 0; const lim = u.searchParams.get('limit'); return rows.slice(off, lim ? off + +lim : undefined); };
const istek = {};
http.createServer(async (req, res) => {
  let govde = ''; for await (const c of req) govde += c;
  const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', 'content-type': 'application/json' };
  if (req.method === 'OPTIONS') { res.writeHead(204, h); return res.end(); }
  const u = new URL(req.url, 'http://x'); const p = u.pathname; let body = '[]';
  if (p === '/__rol') { ROL.ad = u.searchParams.get('r'); res.writeHead(200, h); return res.end('{}'); }
  if (p === '/__istek') { res.writeHead(200, h); return res.end(JSON.stringify(istek)); }
  const user = { id: ROL.ad === 'ogrenci' ? suid : uid, aud: 'authenticated', role: 'authenticated', email: 'ornek@ornek.local', app_metadata: { role: ROL.ad === 'ogrenci' ? 'student' : 'teacher' }, user_metadata: {}, created_at: '2026-09-01T00:00:00Z', factors: [] };
  if (p.startsWith('/auth/v1/user')) body = JSON.stringify(user);
  else if (p.startsWith('/auth/v1/factors') || p.startsWith('/auth/v1/')) body = p.includes('aal') ? '{"currentLevel":"aal1","nextLevel":"aal1"}' : '{}';
  else if (p.startsWith('/rest/v1/rpc/')) { const fn = p.slice(13); istek['rpc:' + fn] = (istek['rpc:' + fn] || 0) + 1;
    if (fn.startsWith('my_kurum')) body = JSON.stringify(kurum());
    else if (fn === 'iki_adim_gecerli') body = 'true';
    else body = 'null'; }
  else if (p.startsWith('/rest/v1/')) { const t = p.slice(9); istek[t] = (istek[t] || 0) + 1; const obj = (req.headers.accept || '').includes('vnd.pgrst.object');
    if (req.method !== 'GET' && req.method !== 'HEAD') body = '[]';
    else { if (t === 'teachers') veri.teachers[0].is_admin = ['kurum', 'sistem'].includes(ROL.ad); let rows = filtre(veri[t] || [], u); if (t === 'teachers' && obj) rows = veri.teachers.filter((x) => x.auth_user_id === uid);
      body = obj ? JSON.stringify(rows[0] || null) : JSON.stringify(rows); h['content-range'] = `0-${Math.max(rows.length - 1, 0)}/${rows.length}`; } }
  else if (p.startsWith('/storage/') || p.startsWith('/functions/')) body = '{}';
  else if (p.startsWith('/realtime/')) { res.writeHead(404, h); return res.end(); }
  res.writeHead(200, h); res.end(body);
}).listen(PORT, '127.0.0.1', () => console.log('sahte', PORT, Object.keys(tablolar).length, 'tablo'));
