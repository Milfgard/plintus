import type { PhilosopherId } from './characters';
import { isOneOf } from './ids';
import type { RoomId } from './rooms';

export const EVIDENCE_IDS = [
  'house_register',
  'slipper',
  'zhkh_receipt',
  'crumbs',
  'boric_acid',
  'lightbulb',
  'mirror',
  'hegel',
  'alarm_clock',
  'seneca_letters',
  'party_card',
  'soap_dish',
] as const;
export type EvidenceId = (typeof EVIDENCE_IDS)[number];

/** Откуда берётся улика (контракт, раздел 2). */
export type EvidenceSource =
  | { readonly kind: 'start' }
  | { readonly kind: 'room'; readonly room: RoomId }
  | { readonly kind: 'trophy'; readonly from: PhilosopherId };

export interface EvidenceInfo<K extends EvidenceId = EvidenceId> {
  readonly id: K;
  readonly name: string;
  readonly description: string;
  readonly source: EvidenceSource;
}

const START: EvidenceSource = { kind: 'start' };
const room = (id: RoomId): EvidenceSource => ({ kind: 'room', room: id });
const trophy = (from: PhilosopherId): EvidenceSource => ({ kind: 'trophy', from });

export const EVIDENCE: { readonly [K in EvidenceId]: EvidenceInfo<K> } = {
  house_register: {
    id: 'house_register',
    name: 'Выписка из домовой книги',
    description: 'Официальная бумага о том, кто прописан в квартире.',
    source: START,
  },
  slipper: {
    id: 'slipper',
    name: 'Тапок',
    description: 'Домашний тапок, стоптанный по пятке.',
    source: room('kitchen'),
  },
  zhkh_receipt: {
    id: 'zhkh_receipt',
    name: 'Квитанция ЖКХ',
    description: 'Счёт за коммунальные услуги с подписью плательщика.',
    source: room('kitchen'),
  },
  crumbs: {
    id: 'crumbs',
    name: 'Хлебные крошки',
    description: 'Горсть крошек со стола.',
    source: room('kitchen'),
  },
  boric_acid: {
    id: 'boric_acid',
    name: 'Банка борной кислоты',
    description: 'Аптечная банка с белым порошком.',
    source: room('bathroom'),
  },
  lightbulb: {
    id: 'lightbulb',
    name: 'Запасная лампочка',
    description: 'Лампочка в картонной упаковке.',
    source: room('bathroom'),
  },
  mirror: {
    id: 'mirror',
    name: 'Карманное зеркальце',
    description: 'Маленькое круглое зеркало.',
    source: room('bathroom'),
  },
  hegel: {
    id: 'hegel',
    name: 'Том Гегеля',
    description: 'Толстая книга в твёрдом переплёте.',
    source: room('room'),
  },
  alarm_clock: {
    id: 'alarm_clock',
    name: 'Будильник',
    description: 'Механический будильник с двумя звонками.',
    source: room('room'),
  },
  seneca_letters: {
    id: 'seneca_letters',
    name: '«Нравственные письма к Плинтусу»',
    description: 'Тонкая книжечка, оставленная Сенекой.',
    source: trophy('seneca'),
  },
  party_card: {
    id: 'party_card',
    name: 'Партбилет товарища Рыжего',
    description: 'Маленькая красная книжица.',
    source: trophy('ryzhiy'),
  },
  soap_dish: {
    id: 'soap_dish',
    name: 'Мыльница Диогена',
    description: 'Пластиковая мыльница, служившая жилищем.',
    source: trophy('diogen'),
  },
};

/** Улики, которые есть у героя с начала игры. */
export const STARTING_INVENTORY: readonly EvidenceId[] = EVIDENCE_IDS.filter(
  (id) => EVIDENCE[id].source.kind === 'start',
);

export function isEvidenceId(value: string): value is EvidenceId {
  return isOneOf(EVIDENCE_IDS, value);
}
