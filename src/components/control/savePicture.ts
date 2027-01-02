/** Puts the pictures below each other into one image, exactly as they are on the screen. */
export async function savePicture(pictures: Iterable<HTMLCanvasElement>, name: string, caption: string): Promise<boolean> {
  const list = [...pictures].filter((c) => c.width > 0 && c.height > 0);
  if (list.length === 0) return false;
  const scale = list[0].width / list[0].clientWidth;
  const foot = Math.round(30 * scale);
  const gap = Math.round(8 * scale);
  const out = document.createElement('canvas');
  out.width = Math.max(...list.map((c) => c.width));
  out.height = list.reduce((sum, c) => sum + c.height + gap, 0) + foot;
  const ctx = out.getContext('2d');
  if (!ctx) return false;
  const style = getComputedStyle(list[0]);
  ctx.fillStyle = style.getPropertyValue('--nb-surface');
  ctx.fillRect(0, 0, out.width, out.height);
  let y = 0;
  for (const c of list) {
    ctx.drawImage(c, 0, y);
    y += c.height + gap;
  }
  ctx.font = `500 ${12 * scale}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = style.getPropertyValue('--nb-muted');
  ctx.textBaseline = 'middle';
  ctx.fillText(caption, 12 * scale, out.height - foot / 2);
  const blob = await new Promise<Blob | null>((done) => out.toBlob(done, 'image/png'));
  if (!blob) return false;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return true;
}
