import { svg } from './dom';

/**
 * Условный знак таракана для плана квартиры и отметок в комнатах: вид сверху, усы, шесть лапок.
 * Рисуется в квадрате 40×40 с центром в (0, 0); цвет — через CSS (`.roach`, `.roach--gone`).
 */
export function roachGlyph(className = 'roach'): SVGGElement {
  const legs = [-1, 1].flatMap((side) =>
    [
      [4, -2, 13, -9],
      [5, 4, 15, 4],
      [4, 10, 12, 17],
    ].map(([x1 = 0, y1 = 0, x2 = 0, y2 = 0]) =>
      svg('line', { x1: x1 * side, y1, x2: x2 * side, y2, class: 'roach-leg' }),
    ),
  );
  return svg('g', { class: className }, [
    ...legs,
    svg('path', { d: 'M -2 -13 C -5 -19 -9 -21 -12 -19 M 2 -13 C 5 -19 9 -21 12 -19', class: 'roach-whisker' }),
    svg('ellipse', { cx: 0, cy: 5, rx: 7, ry: 12, class: 'roach-body' }),
    svg('ellipse', { cx: 0, cy: -7, rx: 6.5, ry: 4.5, class: 'roach-body' }),
    svg('circle', { cx: 0, cy: -12.5, r: 3, class: 'roach-body' }),
    svg('line', { x1: 0, y1: -2, x2: 0, y2: 16, class: 'roach-seam' }),
  ]);
}

/** Отдельная иконка таракана: `<svg>` 40×40 для HTML-разметки. */
export function roachIcon(className: string): SVGSVGElement {
  return svg('svg', { class: className, viewBox: '-20 -20 40 40', 'aria-hidden': 'true' }, [roachGlyph()]);
}
