export type Child = Node | string;

export interface ElementProps {
  readonly className?: string;
  readonly text?: string;
  readonly attrs?: Readonly<Record<string, string>>;
}

/** Создать элемент с классом, атрибутами и детьми. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  children: readonly Child[] = [],
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.className !== undefined) element.className = props.className;
  if (props.text !== undefined) element.textContent = props.text;
  for (const [name, value] of Object.entries(props.attrs ?? {})) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Создать элемент SVG с атрибутами и детьми. */
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string | number>> = {},
  children: readonly (SVGElement | string)[] = [],
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  element.append(...children);
  return element;
}

export interface ButtonProps extends ElementProps {
  readonly disabled?: boolean;
}

/** Кнопка интерфейса. Нажатие не оставляет фокус на кнопке: иначе пробел «дальше» нажимал бы её снова. */
export function button(label: string | readonly Child[], onClick: () => void, props: ButtonProps = {}): HTMLButtonElement {
  const children = typeof label === 'string' ? [label] : label;
  const element = el('button', props, children);
  element.type = 'button';
  element.disabled = props.disabled ?? false;
  element.addEventListener('mousedown', (event) => event.preventDefault());
  element.addEventListener('click', () => {
    if (!element.disabled) onClick();
  });
  return element;
}
