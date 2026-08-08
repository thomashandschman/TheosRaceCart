/**
 * Small DOM builders for the full-screen menus. All copy is simple German.
 */

export interface ScreenHandle {
  el: HTMLElement;
  remove(): void;
}

export function createScreen(parent: HTMLElement, translucent = false): ScreenHandle {
  const el = document.createElement('div');
  el.className = translucent ? 'screen translucent' : 'screen';
  parent.appendChild(el);
  return {
    el,
    remove: () => el.remove(),
  };
}

export function heading(text: string): HTMLElement {
  const h = document.createElement('h1');
  h.textContent = text;
  return h;
}

export function subheading(text: string): HTMLElement {
  const h = document.createElement('h2');
  h.textContent = text;
  return h;
}

export function paragraph(text: string): HTMLElement {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}

export function bigButton(label: string, onClick: () => void, secondary = false): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = secondary ? 'big-btn secondary' : 'big-btn';
  b.textContent = label;
  // pointerup rather than click: `click` on iOS waits out the double-tap
  // window, which makes every menu feel laggy.
  b.addEventListener('pointerup', (e) => {
    e.preventDefault();
    onClick();
  });
  return b;
}

export function row(...children: HTMLElement[]): HTMLElement {
  const div = document.createElement('div');
  div.className = 'diff-row';
  div.append(...children);
  return div;
}
