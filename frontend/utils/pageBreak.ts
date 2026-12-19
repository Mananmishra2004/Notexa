export function splitHtmlByHeight(
  html: string,
  maxHeight: number,
  width: number
): { head: string; tail: string } {
  const host = document.createElement('div');
  host.style.cssText = `
    position: fixed;
    left: -9999px;
    top: 0;
    width: ${width}px;
    visibility: hidden;
    pointer-events: none;
    font-size: 16px;
    line-height: 1.625;
    padding: 0;
    margin: 0;
    white-space: pre-wrap;
    word-wrap: break-word;
  `;
  host.innerHTML = html;
  document.body.appendChild(host);

  const totalHeight = host.getBoundingClientRect().height;
  if (totalHeight <= maxHeight) {
    host.remove();
    return { head: html, tail: '' };
  }

  const blocks = Array.from(host.children);
  let cutIndex = blocks.length;
  for (let i = 0; i < blocks.length; i++) {
    const rect = (blocks[i] as HTMLElement).getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    if (rect.bottom - hostRect.top > maxHeight) {
      cutIndex = i;
      break;
    }
  }

  if (cutIndex === 0) {
    const text = host.textContent || '';
    const headChars = splitTextByHeight(text, maxHeight, width);
    host.remove();
    return {
      head: `<p>${escapeHtml(headChars)}</p>`,
      tail: `<p>${escapeHtml(text.slice(headChars.length))}</p>`,
    };
  }

  const headHtml = blocks.slice(0, cutIndex).map((n) => n.outerHTML).join('');
  const tailHtml = blocks.slice(cutIndex).map((n) => n.outerHTML).join('');
  host.remove();
  return { head: headHtml, tail: tailHtml };
}

function splitTextByHeight(text: string, maxHeight: number, width: number): string {
  const probe = document.createElement('div');
  probe.style.cssText = `
    position: fixed; left: -9999px; top: 0;
    width: ${width}px; visibility: hidden;
    font-size: 16px; line-height: 1.625;
    white-space: pre-wrap; word-wrap: break-word;
  `;
  document.body.appendChild(probe);
  let low = 0;
  let high = text.length;
  let best = 0;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    probe.textContent = text.slice(0, mid);
    if (probe.getBoundingClientRect().height <= maxHeight) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  probe.remove();
  return text.slice(0, best);
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}