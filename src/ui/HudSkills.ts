import type { GameEventBus } from '../core/events';
import type { GameState, GameStore } from '../core/state';
import { SKILL_IDS, SKILLS, type SkillId } from '../data/skills';
import { el } from './dom';
import { allSkillsProgress } from './model/skills';

/** Подсказка при наведении: откуда берутся навыки и что значит пометка у реплики. */
const SKILLS_HINT =
  'Навыки растут за удачные ходы, победы и осмотр квартиры. ' +
  'Реплика с пометкой «[Логика 40]» открывается, когда навык не ниже числа в пометке.';

interface SkillRow {
  readonly row: HTMLElement;
  readonly fill: HTMLElement;
  readonly value: HTMLElement;
}

/**
 * Навыки в ряду кнопок HUD: у каждого имя, короткая линейка 0–100 в цвете навыка и число.
 * Значения идут за хранилищем — ход сюжета, новая игра, загрузка сохранения; изменение навыка
 * (`skill:changed`) коротко подсвечивает его строку.
 */
export class HudSkills {
  readonly element: HTMLElement;
  readonly #rows: { readonly [K in SkillId]: SkillRow };
  readonly #unsubscribe: (() => void)[];

  constructor(store: GameStore, events: GameEventBus) {
    this.#rows = {
      logic: HudSkills.#row('logic'),
      rhetoric: HudSkills.#row('rhetoric'),
    };
    this.element = el(
      'div',
      { className: 'hud-skills', attrs: { 'data-testid': 'hud-skills', role: 'group', 'aria-label': 'Навыки', title: SKILLS_HINT } },
      SKILL_IDS.map((skill) => this.#rows[skill].row),
    );
    this.#render(store.state.skills);
    this.#unsubscribe = [
      store.subscribe((state, previous) => {
        if (state.skills !== previous.skills) this.#render(state.skills);
      }),
      events.on('skill:changed', ({ skill }) => this.#flash(skill)),
    ];
  }

  /** Погасить подсветку (новая игра, загрузка). */
  reset(): void {
    for (const skill of SKILL_IDS) this.#rows[skill].row.classList.remove('hud-skill--changed');
  }

  dispose(): void {
    for (const unsubscribe of this.#unsubscribe) unsubscribe();
    this.element.remove();
  }

  #render(skills: GameState['skills']): void {
    for (const progress of allSkillsProgress(skills)) {
      const { fill, value } = this.#rows[progress.skill];
      fill.style.width = `${progress.fraction * 100}%`;
      value.textContent = String(progress.value);
    }
  }

  /** Подсветка строки; повторное изменение во время подсветки запускает её заново. */
  #flash(skill: SkillId): void {
    const { row } = this.#rows[skill];
    row.classList.remove('hud-skill--changed');
    // Чтение размера применяет снятие класса: без него анимация не начнётся заново.
    void row.offsetWidth;
    row.classList.add('hud-skill--changed');
  }

  static #row(skill: SkillId): SkillRow {
    const fill = el('span', { className: 'hud-skill-fill' });
    const value = el('span', { className: 'hud-skill-value', attrs: { 'data-testid': `hud-skill-${skill}` } });
    const row = el('div', { className: `hud-skill skill--${skill}`, attrs: { 'data-skill': skill } }, [
      el('span', { className: 'hud-skill-name', text: SKILLS[skill].name }),
      el('span', { className: 'hud-skill-ruler', attrs: { 'aria-hidden': 'true' } }, [fill]),
      value,
    ]);
    row.addEventListener('animationend', (event) => {
      if (event.target === row) row.classList.remove('hud-skill--changed');
    });
    return { row, fill, value };
  }
}
