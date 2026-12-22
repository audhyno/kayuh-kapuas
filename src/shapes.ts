import { COURSES } from './sim/courses.ts';
import { AFTER, LENGTH, at, course, useRiver } from './sim/river.ts';

/** The rivers as lines on a map, drawn from the course that is really raced. North is up. */
export const MAPS: { box: string; line: string; start: [number, number]; end: [number, number] }[] = [];

/** Has to run before a race uses the river. */
export function drawMaps() {
  COURSES.forEach((_, i) => {
    useRiver(i, 0);
    const pts: [number, number][] = [];
    for (let s = -60; s <= LENGTH + Math.min(60, AFTER); s += 20) {
      const p = at(s, 0);
      pts.push([p.x, p.z]);
    }
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = 84 / Math.max(x1 - x0, y1 - y0);
    const f = ([x, y]: [number, number]): [number, number] => [Math.round((8 + (x - x0) * k + (84 - (x1 - x0) * k) / 2) * 10) / 10, Math.round((8 + (y - y0) * k + (84 - (y1 - y0) * k) / 2) * 10) / 10];
    const a = at(0, 0);
    const z = at(LENGTH, 0);
    MAPS.push({ box: '0 0 100 100', line: `M${pts.map((p) => f(p).join(' ')).join('L')}`, start: f([a.x, a.z]), end: f([z.x, z.z]) });
  });
}

export function mapOf(i: number, className = 'peta'): SVGSVGElement {
  const m = MAPS[i];
  const box = document.createElement('div');
  box.innerHTML = `<svg class="${className}" viewBox="${m.box}" aria-hidden="true"><path d="${m.line}"/><circle cx="${m.start[0]}" cy="${m.start[1]}" r="5"/><path class="finis" d="M${m.end[0]} ${m.end[1]}v-17l13 4.500-13 4.500"/></svg>`.replaceAll('4.500', '4.5');
  return box.firstElementChild as SVGSVGElement;
}
export const nameOf = (i: number) => COURSES[i].name;
export const here = () => COURSES.indexOf(course);
