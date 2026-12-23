/* EBTNearby partner widget. Copy and paste:
 *   <script src="https://ebtnearby.com/embed.js" data-zip="30303" async></script>
 * Options: data-zip (5 digits), data-county ("georgia/fulton-county"), data-type ("SM" or "supermarkets"),
 * data-limit (1 to 50), data-theme ("light", "dark", "auto").
 * It puts the EBTNearby store box (/embed/) in an iframe right after the script tag, sizes the frame to its
 * content and adds "Powered by EBTNearby" with a link to the matching county page. The frame runs on our
 * domain: this script never reads the host page, sets no cookie and sends nothing. Several on one page work.
 * Not affiliated with USDA or any state agency. */
(function () {
  var me = document.currentScript, origin = 'https://ebtnearby.com';
  try { if (me && me.src) origin = new URL(me.src).origin; } catch (e) {}
  var W = window.__ebtnEmbed = window.__ebtnEmbed || { n: 0, f: {} };
  var tags = document.querySelectorAll('script[src*="/embed.js"]');
  for (var i = 0; i < tags.length; i++) {
    var s = tags[i], d = s.dataset, src;
    try { src = new URL(s.src, location.href); } catch (e) { continue; }
    if (d.ebtnDone || src.origin !== origin || !/\/embed\.js$/.test(src.pathname)) continue;
    d.ebtnDone = '1';
    var id = 'ebtn' + (++W.n), q = new URLSearchParams({ via: 'script', id: id });
    ['zip', 'county', 'type', 'limit', 'theme'].forEach(function (k) { if (d[k]) q.set(k, d[k]); });
    var county = /^[a-z-]+\/[a-z0-9-]+$/.test(d.county || '') ? '/' + d.county + '/' : '/';
    var box = document.createElement('div'), f = document.createElement('iframe'), p = document.createElement('p'), a = document.createElement('a');
    box.className = 'ebtn-embed';
    box.style.cssText = 'max-width:560px;margin:1em 0';
    f.src = origin + '/embed/?' + q;
    f.title = 'Stores that take EBT' + (d.zip ? ' near ' + d.zip : '') + ', from EBTNearby';
    f.loading = 'lazy';
    f.style.cssText = 'display:block;width:100%;height:460px;border:1px solid #d9e1dd;border-radius:12px;background:#fff';
    p.style.cssText = 'margin:6px 2px 0;font:13px/1.4 system-ui,sans-serif;color:#5d6b65';
    a.href = origin + county;
    a.textContent = 'Powered by EBTNearby';
    a.style.cssText = 'color:#0e7c61;font-weight:600';
    p.appendChild(a);
    p.appendChild(document.createTextNode('. Not affiliated with USDA or any state agency.'));
    box.appendChild(f);
    box.appendChild(p);
    (s.parentNode && s.parentNode !== document.head ? s.parentNode.insertBefore(box, s.nextSibling) : document.body.appendChild(box));
    W.f[id] = { f: f, a: a };
  }
  if (W.on) return;
  W.on = 1;
  window.addEventListener('message', function (e) {
    var m = e.data, x = m && m.ebtn === 'size' && W.f[m.id];
    if (!x || e.origin !== origin || e.source !== x.f.contentWindow) return;
    if (m.h > 0) x.f.style.height = Math.min(Math.max(m.h, 120), 2400) + 'px';
    if (/^\/[a-z0-9\-\/]*\/(#[a-z0-9-]+)?$/.test(m.url || '')) {
      x.a.href = origin + m.url;
      if (m.place) x.a.title = 'Stores that take EBT in ' + String(m.place).slice(0, 80);
    }
  });
})();
