// Text size control (owner-approved 2026-12-22): normal, large, extra large. The choice stays on the device
// (localStorage ebtn-text) and is applied before first paint by a tiny inline script in <head> (no flash of the
// wrong size). site.js (last block) handles the buttons, the phone menu sheet copy and the text_size event; the CSS is
// the "text size" block at the end of site.css. Without JavaScript the control is hidden (html.tjs shows it).
export const TEXT_KEY = 'ebtn-text';

export const textSizeHead = `<script>(function(d){d.classList.add('tjs');try{var t=localStorage.getItem('${TEXT_KEY}');if(t==='l'||t==='xl')d.setAttribute('data-text',t)}catch(e){}})(document.documentElement)</script>`;

const OPTS = [['n', 'Normal text'], ['l', 'Large text'], ['xl', 'Extra large text']];

/** The header control: "Text size" and three A buttons of growing size (the words are in each button's name). */
export function textSizeControl() {
  return `<div class="tsize" role="group" aria-labelledby="tsize-l"><span id="tsize-l" class="tsize-l">Text size</span>${OPTS.map(([k, label]) =>
    `<button type="button" class="ts-${k}" data-text-size="${k}" aria-pressed="${k === 'n'}"><span aria-hidden="true">A</span><span class="vh">${label}</span></button>`).join('')}</div>`;
}
