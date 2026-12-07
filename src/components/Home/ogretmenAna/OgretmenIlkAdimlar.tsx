// Aşama 616: öğretmen ana sayfasında ilk adımlar şeridi (yeni öğretmen için; hepsi bitince kendiliğinden kalkar)
import React from 'react';
import { dataService } from '../../../services/dataService';
import { gezildiMi } from '../../../lib/gezilen';
import { IlkAdimlar, type IlkAdim } from '../IlkAdimlar';
import { useOgretmenAnaBaglam } from './useOgretmenAnaSayfa';

export const OgretmenIlkAdimlar: React.FC = () => {
  const { currentTeacher, benimOdev, go } = useOgretmenAnaBaglam();
  const kisi = currentTeacher?.id;
  const adimlar: IlkAdim[] = [];
  if (dataService.canUseTab('homework') && dataService.canGiveHomework())
    adimlar.push({ id: 'odev', ad: 'İlk ödevini ver', alt: 'Sınıfa ya da öğrenciye ödev; teslimleri buradan izlersin', bitti: benimOdev.length > 0, on: () => go('homework', ['action', 'homework-create', '']) });
  if (dataService.canUseTab('etuts'))
    adimlar.push({ id: 'etut', ad: 'Etüt takvimine bak', alt: 'Haftalık etütler, yoklama ve etüt ekleme', bitti: gezildiMi(kisi, 't:etuts'), on: () => go('etuts') });
  if (dataService.canUseTab('haftam'))
    adimlar.push({ id: 'haftam', ad: "Haftam'ı aç", alt: 'Haftalık ders planın: ders ders, adım adım', bitti: gezildiMi(kisi, 't:haftam'), on: () => go('haftam') });
  else if (dataService.canUseTab('students'))
    adimlar.push({ id: 'ogr', ad: 'Öğrencilerine bak', alt: 'Sınıfların ve öğrenci kartları', bitti: gezildiMi(kisi, 't:students'), on: () => go('students') });
  return <IlkAdimlar kisi={kisi} adimlar={adimlar} />;
};
