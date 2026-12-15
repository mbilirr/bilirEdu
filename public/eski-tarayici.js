// Aşama 707: uygulamanın çalışamayacağı kadar eski tarayıcıda (ör. iOS 14 ve öncesi) beyaz sayfa yerine açıklama.
// Bilerek eski söz dizimiyle yazıldı. Uygulama (Safari 15 ve sonrası için derlenir) açılabiliyorsa hiçbir şey yapmaz.
(function () {
  try {
    new Function('class A { #a = 1; static b = 1; #c() { return this.#a; } } return null ?? new A();');
    return;
  } catch (e) {}
  var kok = document.getElementById('root');
  if (!kok) return;
  kok.innerHTML =
    '<div style="max-width:420px;margin:64px auto;padding:24px;font:16px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#0f172a;background:#fff;border:1px solid #e2e8f0;border-radius:12px">' +
    '<h1 style="font-size:20px;margin:0 0 8px">Tarayıcınız çok eski</h1>' +
    '<p style="margin:0">biliredu bu tarayıcıda açılamıyor. Telefonunuzun ya da bilgisayarınızın yazılımını güncelleyin veya güncel bir tarayıcı (Chrome, Safari, Edge) kullanın.</p>' +
    '</div>';
})();
