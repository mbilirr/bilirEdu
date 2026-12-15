// Aşama 707: uygulamanın çalışamayacağı kadar eski tarayıcıda (ör. iOS 14 ve öncesi) beyaz sayfa yerine açıklama.
// Bilerek eski söz dizimiyle yazıldı. Uygulama (Safari 15 ve sonrası için derlenir) açılabiliyorsa hiçbir şey yapmaz.
// Aşama 715 (ACİL): denetim eskiden new Function(...) ile yapılıyordu; sitenin güvenlik kuralı (CSP, 'unsafe-eval' yok)
// bunu HER tarayıcıda engellediği için güncel Safari / Chrome / Edge de "çok eski" sayılıyordu. Artık kod çalıştırmadan,
// yalnız özellik varlığına bakılır; şüphede uyarı gösterilmez (uygulama açılmayı dener).
(function () {
  var eski = false;
  try {
    // Safari 14.1 / Chrome 85 öncesi: bunlardan biri yoksa uygulama kesin açılamaz
    if (typeof Promise === 'undefined' || typeof Promise.any !== 'function') eski = true;
    else if (typeof String.prototype.replaceAll !== 'function') eski = true;
    else if (typeof window.WeakRef !== 'function') eski = true;
    else {
      // Yalnız Safari motoru (iPhone / iPad'deki bütün tarayıcılar dahil): Safari 14.x'te uygulama açılmaz.
      // Safari 15 ile gelen Error "cause" desteği yoksa eski sayılır. Chrome / Edge / Firefox bu denetime girmez.
      var ua = navigator.userAgent || '';
      var webkit = /AppleWebKit/.test(ua) && !/Chrome\/|Chromium\/|Edg\/|Firefox\//.test(ua);
      if (webkit) {
        var hata = new Error('x', { cause: 1 });
        if (!('cause' in hata)) eski = true;
      }
    }
  } catch (e) {
    eski = false;
  }
  if (!eski) return;
  var kok = document.getElementById('root');
  // Uygulama zaten açıldıysa üzerine yazılmaz (eski sürümde açılmış uygulamanın yerine uyarı yazılabiliyordu)
  if (!kok || kok.childNodes.length) return;
  kok.innerHTML =
    '<div style="max-width:420px;margin:64px auto;padding:24px;font:16px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#0f172a;background:#fff;border:1px solid #e2e8f0;border-radius:12px">' +
    '<h1 style="font-size:20px;margin:0 0 8px">Tarayıcınız çok eski</h1>' +
    '<p style="margin:0">biliredu bu tarayıcıda açılamıyor. Telefonunuzun ya da bilgisayarınızın yazılımını güncelleyin veya güncel bir tarayıcı (Chrome, Safari, Edge) kullanın.</p>' +
    '</div>';
})();
