/* Runs inside the page. Finds what makes a screen hard to use by touch. Stricter than audit.js. */
(() => {
  const problems = [];
  const MIN = 43.5; // 44 px, allowing for rounding
  const width = document.documentElement.clientWidth;
  const modal = document.querySelector('dialog[open]');
  const root = modal ?? document.body;
  // Text for screen readers is clipped to one pixel.
  const clipped = (e) => {
    for (let n = e; n && n !== document.body; n = n.parentElement) if (n.offsetWidth <= 1 && n.offsetHeight <= 1 && getComputedStyle(n).position === 'absolute') return true;
    return false;
  };
  const visible = (e) => e.getClientRects().length > 0 && !clipped(e) && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr-only, [inert]');
  const describe = (e) => `<${e.tagName.toLowerCase()}> “${(e.getAttribute('aria-label') || e.innerText || e.id || '').trim().replace(/\s+/g, ' ').slice(0, 36)}”`;
  const scrollsInside = (e) => {
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) if (/(auto|scroll)/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth) return true;
    return false;
  };

  const controls = [...root.querySelectorAll('button, a[href], input, select, textarea, summary, [role=button]')].filter((e) => visible(e) && e.type !== 'hidden');
  const area = (e) => (e.closest('label') ?? (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`) && ['checkbox', 'radio'].includes(e.type) ? document.querySelector(`label[for="${CSS.escape(e.id)}"]`) : e)).getBoundingClientRect();
  let small = 0;
  for (const e of controls) {
    const r = area(e);
    if (r.width < MIN || r.height < MIN) {
      small++;
      problems.push(`small ${r.width.toFixed(0)}×${r.height.toFixed(0)} ${describe(e)}`);
    }
    if ((r.left < -1 || r.right > width + 1) && !scrollsInside(e)) problems.push(`outside the window ${describe(e)}`);
  }

  // The part of an element that scrolling boxes around it leave visible.
  const seen = (e) => {
    const r = e.getBoundingClientRect();
    const box = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).overflowY === 'visible') continue;
      const c = n.getBoundingClientRect();
      box.left = Math.max(box.left, c.left);
      box.right = Math.min(box.right, c.right);
      box.top = Math.max(box.top, c.top);
      box.bottom = Math.min(box.bottom, c.bottom);
    }
    return box;
  };

  // Controls that lie on top of each other.
  const boxes = controls.filter((e) => !e.closest('.nb-tabbar')).map((e) => [e, seen(e)]);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, p] = boxes[i];
      const [b, q] = boxes[j];
      if (a.contains(b) || b.contains(a) || a.closest('header.sticky, .sticky') !== b.closest('header.sticky, .sticky')) continue;
      if (getComputedStyle(a.closest('header') ?? a).position === 'sticky' || getComputedStyle(b.closest('header') ?? b).position === 'sticky') continue;
      if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) problems.push(`overlap ${describe(a)} and ${describe(b)}`);
    }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const e = walker.currentNode.parentElement;
    if (!walker.currentNode.data.trim() || !e || !visible(e) || e.closest('option, script, style, [aria-hidden=true]')) continue;
    const s = getComputedStyle(e);
    if (parseFloat(s.fontSize) < 12) problems.push(`text ${s.fontSize} ${describe(e)}`);
    if (s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && !/(auto|scroll)/.test(s.overflowX)) problems.push(`text cut off ${describe(e)}`);
    const range = document.createRange();
    range.selectNode(walker.currentNode);
    const r = range.getBoundingClientRect();
    if (r.width && r.right > width + 1 && !scrollsInside(e)) problems.push(`text outside the window ${describe(e)}`);
  }
  if (document.documentElement.scrollWidth > width) problems.push(`page scrolls sideways by ${document.documentElement.scrollWidth - width} px`);
  if (modal) {
    const r = modal.getBoundingClientRect();
    if (r.left < -1 || r.right > width + 1 || r.top < -1 || r.bottom > innerHeight + 1) problems.push('dialog larger than the window');
  }
  const top = document.querySelector('header')?.getBoundingClientRect().height ?? 0;
  return { problems: [...new Set(problems)], controls: controls.length, small, height: document.documentElement.scrollHeight, header: Math.round(top) };
})()
