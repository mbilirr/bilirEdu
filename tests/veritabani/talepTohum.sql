-- Aşama 750: sınama kişileri (uydurma; gerçek kurum / kişi yok). A ve B açık, C'de Talepler bölümü kapalı.
insert into public.kurumlar(id, name, modules) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Örnek Okul A', '{"talep":true}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Örnek Okul B', '{"talep":true}'),
  ('cccccccc-0000-0000-0000-000000000003', 'Kapalı Okul C', '{"talep":false}');
insert into public.teachers(id, kurum_id, auth_user_id, name, branch, email, is_admin) values
  ('t-ogr1', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Öğretmen Bir', 'Fen Bilimleri', 'ogr1@ornek.test', false),
  ('t-ogr2', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'Öğretmen İki', 'Matematik', 'ogr2@ornek.test', false),
  ('t-my1', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'Yardımcı Bir', '', 'my1@ornek.test', false),
  ('t-my2', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'Yardımcı İki', '', 'my2@ornek.test', false),
  ('t-mud', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'Müdür Bey', '', 'mud@ornek.test', false),
  ('t-adm', 'aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'Yönetici', '', 'adm@ornek.test', true),
  ('t-ogrB', 'bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'B Öğretmen', 'Türkçe', 'ob@ornek.test', false),
  ('t-myB', 'bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b2', 'B Yardımcı', '', 'mb@ornek.test', false),
  ('t-ogrC', 'cccccccc-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c1', 'C Öğretmen', '', 'oc@ornek.test', false),
  ('t-myC', 'cccccccc-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c2', 'C Yardımcı', '', 'mc@ornek.test', false);
insert into public.teacher_roles(teacher_id, role) values
  ('t-ogr1', 'ogretmen'), ('t-ogr2', 'ogretmen'), ('t-my1', 'mudur_yardimcisi'), ('t-my2', 'mudur_yardimcisi'), ('t-mud', 'mudur'),
  ('t-ogrB', 'ogretmen'), ('t-myB', 'mudur_yardimcisi'), ('t-ogrC', 'ogretmen'), ('t-myC', 'mudur_yardimcisi');
