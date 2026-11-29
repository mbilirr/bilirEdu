// ============================================================================
// Aşama 438: KİŞİLER › ÖĞRETMENLER. Yönetim › Öğretmenler ile AYNI bileşen (AdminUserManagement, öğretmene kilitli):
// ekleme, düzenleme, rol, sınıf ve ders, giriş bilgisi, çalışma karnesi tek yerde yazılıdır, burada yalnız açılır.
// Yalnız kurum idaresi görür (dataService.canKisilerOgretmen).
// ============================================================================
import React from 'react';
import AdminUserManagement from '../../Admin/AdminUserManagement';
import { dataService } from '../../../services/dataService';

export const OgretmenlerSekmesi: React.FC = () => {
  const my = dataService.getMyKurum();
  return <AdminUserManagement currentAdmin={dataService.getCurrentTeacher()} roleLock="teacher" roleSettings={my.roleSettings || {}} embedded />;
};

export default OgretmenlerSekmesi;
