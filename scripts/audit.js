/* Runs inside the page. Returns a list of accessibility and layout problems. */
(() => {
  const problems = [];
  const visible = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr-only');
  const describe = (e) => `<${e.tagName.toLowerCase()}> “${(e.getAttribute('aria-label') || e.innerText || e.id || '').trim().replace(/\s+/g, ' ').slice(0, 40)}”`;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = (color) => {
    if (!cache.has(color)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      cache.set(color, [...ctx.getImageData(0, 0, 1, 1).data]);
    }
    return cache.get(color);
  };
  const over = (a, b) => [0, 1, 2].map((i) => (a[i] * a[3] + b[i] * (255 - a[3])) / 255);
  const lum = (c) => {
    const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const background = (e) => {
    const stack = [];
    for (let n = e; n; n = n.parentElement) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) stack.push(c);
      if (c[3] === 255) break;
    }
    return stack.reverse().reduce((base, c) => over(c, base), [255, 255, 255]);
  };

  // Text contrast (WCAG 1.4.3). Disabled controls are exempt.
  const worst = { ratio: 99, what: '' };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const e = walker.currentNode.parentElement;
    if (!walker.currentNode.data.trim() || !e || !visible(e) || e.closest(':disabled, option, script, style')) continue;
    const s = getComputedStyle(e);
    const bg = background(e);
    const a = lum(over(rgba(s.color), bg));
    const b = lum(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const px = parseFloat(s.fontSize);
    const need = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < worst.ratio) Object.assign(worst, { ratio, what: describe(e) });
    if (ratio < need) problems.push(`contrast ${ratio.toFixed(2)} (needs ${need}): ${describe(e)}`);
  }

  // Every control needs a name (4.1.2) and a usable size (2.5.8).
  for (const e of document.querySelectorAll('button, a[href], input, select, textarea, [role=button], canvas')) {
    if (!visible(e) || e.type === 'hidden') continue;
    const labelled = (e.getAttribute('aria-labelledby') || '').split(' ').some((id) => id && document.getElementById(id));
    const name = e.getAttribute('aria-label') || labelled || e.innerText?.trim() || e.labels?.[0]?.innerText || e.title;
    if (!name) problems.push(`no accessible name: ${e.outerHTML.slice(0, 90)}`);
    const r = e.getBoundingClientRect();
    if (e.tagName !== 'CANVAS' && !e.closest('label') && (r.width < 24 || r.height < 24)) problems.push(`target ${r.width.toFixed(0)}×${r.height.toFixed(0)}: ${describe(e)}`);
  }

  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  for (const id of new Set(ids.filter((v, i) => ids.indexOf(v) !== i))) problems.push(`duplicate id ${id}`);

  let level = 0;
  for (const h of document.querySelectorAll('h1, h2, h3, h4, h5')) {
    const n = Number(h.tagName[1]);
    if (n > level + 1) problems.push(`heading skips from h${level} to h${n}: ${describe(h)}`);
    level = n;
  }
  if (document.querySelectorAll('h1').length !== 1) problems.push('not exactly one h1');
  if (document.querySelectorAll('main').length !== 1) problems.push('not exactly one main');

  const width = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > width) {
    const wide = [...document.querySelectorAll('main *, header *')].filter((e) => visible(e) && e.getBoundingClientRect().right > width + 1 && !e.closest('.overflow-x-auto, .overflow-y-auto'));
    problems.push(`page scrolls sideways by ${document.documentElement.scrollWidth - width}px: ${wide.slice(0, 3).map(describe)}`);
  }
  return { problems: [...new Set(problems)], worst: `${worst.ratio.toFixed(2)} ${worst.what}` };
})()
