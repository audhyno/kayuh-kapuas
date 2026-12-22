type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** `h('button.utama', { onclick }, 'Mulai')`. Text is always text, never markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, props: Props | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name) as HTMLElementTagNameMap[K];
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') for (const [p, x] of Object.entries(v as Record<string, string>)) el.style.setProperty(p, x);
    else if (k in el && typeof v !== 'string') (el as unknown as Props)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, children);
  return el;
}
const add = (el: Element, children: Child[]) => el.append(...children.filter((c) => c !== null && c !== undefined && c !== false).map((c) => (typeof c === 'number' ? String(c) : (c as Node | string))));
export function fill(el: Element, ...children: Child[]) {
  el.replaceChildren();
  add(el, children);
}

const SVG = 'http://www.w3.org/2000/svg';
/** An icon from the sheet in index.html. */
export function icon(name: string, className = ''): SVGSVGElement {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('class', `ikon ${className}`.trim());
  s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(SVG, 'use');
  u.setAttribute('href', `#i-${name}`);
  s.append(u);
  return s;
}

/** Restarts a CSS animation. */
export function replay(el: Element, name: string) {
  el.classList.remove(name);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(name);
}

let timer = 0;
/** A short message at the top of the picture. */
export function toast(text: string, seconds = 3) {
  const el = $('kilat');
  el.textContent = text;
  el.classList.add('ada');
  clearTimeout(timer);
  timer = window.setTimeout(() => el.classList.remove('ada'), seconds * 1000);
}

/** One of several, as buttons that behave like radio buttons. */
export function choice<T extends number | string>(label: string, className: string, options: { value: T; face: Child[]; title?: string; disabled?: boolean }[], value: T, pick: (v: T) => void): HTMLFieldSetElement {
  const name = `p${Math.random().toString(36).slice(2, 8)}`;
  return h(`fieldset.${className}` as 'fieldset', { oninput: (e: Event) => pick(options[Number((e.target as HTMLInputElement).value)].value) },
    h('legend', null, label),
    ...options.map((o, i) => h('label', { title: o.title }, h('input', { type: 'radio', name, value: String(i), checked: o.value === value, disabled: o.disabled, 'aria-label': o.title }), h('span', null, ...o.face))));
}
