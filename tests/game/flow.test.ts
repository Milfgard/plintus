import { describe, expect, it } from 'vitest';
import { createInitialState, type GameState } from '../../src/core/state';
import { PLINTH_CAMERA, PLINTH_CRACK } from '../../src/data/art';
import {
  finaleRetry,
  destinationAfterDispute,
  disputeStage,
  INTRO_KNOT,
  nextDestination,
  resumedDestination,
} from '../../src/game/flow';

const afterIntro: GameState = { ...createInitialState(), ink: '{"stub":true}' };

function gone(...ids: string[]): GameState {
  return { ...afterIntro, flags: ids.map((id) => `${id}_gone`) };
}

describe('маршрут кампании: между сценами', () => {
  it('сюжет ещё не запускался — вступление', () => {
    expect(nextDestination(createInitialState())).toEqual({ kind: 'story', knot: INTRO_KNOT });
  });

  it('после вступления — карта квартиры', () => {
    expect(nextDestination(afterIntro)).toEqual({ kind: 'map' });
  });

  it('«Продолжить» возвращает туда, где игрок был: на карту или в комнату', () => {
    expect(nextDestination({ ...afterIntro, location: 'kitchen' })).toEqual({ kind: 'room', room: 'kitchen' });
    expect(nextDestination({ ...gone('seneca', 'diogen'), location: 'room' })).toEqual({ kind: 'room', room: 'room' });
  });

  it('сохранение в запертой комнате (нарушенное) ведёт на карту', () => {
    expect(nextDestination({ ...gone('seneca'), location: 'room' })).toEqual({ kind: 'map' });
  });

  it('достигнутая концовка — её экран, где бы игрок ни был', () => {
    expect(nextDestination({ ...afterIntro, location: 'room', ending: 'coexist' })).toEqual({
      kind: 'ending',
      ending: 'coexist',
    });
  });
});

describe('маршрут кампании: после диспута', () => {
  it('победа — обратно в комнату таракана', () => {
    expect(destinationAfterDispute('seneca', 'win', gone('seneca'))).toEqual({ kind: 'room', room: 'kitchen' });
    expect(destinationAfterDispute('berkeley', 'win', gone('berkeley'))).toEqual({ kind: 'room', room: 'bathroom' });
    expect(destinationAfterDispute('sartrakan', 'win', gone('sartrakan'))).toEqual({ kind: 'room', room: 'room' });
  });

  it('поражение — экран чая', () => {
    expect(destinationAfterDispute('ryzhiy', 'lose', afterIntro)).toEqual({ kind: 'defeat', opponent: 'ryzhiy' });
  });

  it('спор с Сократом кончается концовкой: поражение ведёт не на чай, а на её экран', () => {
    const lost = { ...afterIntro, ending: 'hero_leaves' } as const;
    expect(destinationAfterDispute('sokrat', 'lose', lost)).toEqual({ kind: 'ending', ending: 'hero_leaves' });
    const accepted = { ...afterIntro, ending: 'coexist' } as const;
    expect(destinationAfterDispute('sokrat', null, accepted)).toEqual({ kind: 'ending', ending: 'coexist' });
  });
});

describe('маршрут кампании: возврат к последнему спору с концовки', () => {
  it('«Жилец уходит», пока не выпиты все три чашки, — кнопка есть', () => {
    expect(finaleRetry({ ...afterIntro, ending: 'hero_leaves', defeats: 0 })).toBe('last_dispute');
    expect(finaleRetry({ ...afterIntro, ending: 'hero_leaves', defeats: 2 })).toBe('last_dispute');
  });

  it('после третьего поражения уход окончательный — только титул', () => {
    expect(finaleRetry({ ...afterIntro, ending: 'hero_leaves', defeats: 3 })).toBeNull();
  });

  it('«Все ушли»: повторить спор с Сократом можно, если Логика и Риторика дотягивают до «Сосуществования»', () => {
    const allGone = { ...afterIntro, ending: 'all_gone' } as const;
    expect(finaleRetry({ ...allGone, skills: { logic: 65, rhetoric: 65 } })).toBe('socrates_again');
    expect(finaleRetry({ ...allGone, skills: { logic: 100, rhetoric: 60 } })).toBeNull();
    expect(finaleRetry({ ...allGone, skills: { logic: 60, rhetoric: 100 } })).toBeNull();
    expect(finaleRetry(allGone)).toBeNull();
  });

  it('с «Сосуществования» и без концовки вернуться нельзя', () => {
    expect(finaleRetry({ ...afterIntro, ending: 'coexist', skills: { logic: 100, rhetoric: 100 } })).toBeNull();
    expect(finaleRetry(afterIntro)).toBeNull();
  });
});

describe('маршрут кампании: сохранение посреди сцены', () => {
  it('диспут, осмотр в своей комнате или сцена сюжета', () => {
    const dispute = { ...afterIntro, dispute: { opponent: 'diogen', conviction: 60, composure: 2, emotion: 'calm', outcome: null } } as const;
    expect(resumedDestination(dispute, 'diogen')).toEqual({ kind: 'dispute', opponent: 'diogen' });
    expect(resumedDestination(afterIntro, 'look_bathroom_tap')).toEqual({ kind: 'room', room: 'bathroom' });
    expect(resumedDestination(afterIntro, INTRO_KNOT)).toEqual({ kind: 'story', knot: INTRO_KNOT });
  });
});

describe('оформление диспута', () => {
  it('фон — комната таракана; за плинтусом — свой фон с камерой', () => {
    expect(disputeStage('seneca')).toEqual({ background: 'kitchen', camera: null });
    expect(disputeStage('diogen')).toEqual({ background: 'bathroom', camera: null });
    expect(disputeStage('sokrat')).toEqual({ background: 'plinth', camera: PLINTH_CAMERA });
  });

  it('камера за плинтусом смотрит на щель и ставит её правее колонки реплик (до x 1228)', () => {
    expect(PLINTH_CAMERA.focus).toEqual(PLINTH_CRACK);
    expect(PLINTH_CAMERA.at.x).toBeGreaterThan(1228);
    expect(PLINTH_CAMERA.zoom).toBeGreaterThanOrEqual(1);
  });
});
