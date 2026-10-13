import type { GameEventBus, GameEvents } from '../core/events';
import type { GameStore } from '../core/state';
import type { StoryIssue } from './issues';
import type { LineCommand } from './tags';

export interface CommandContext {
  readonly store: GameStore;
  readonly events: GameEventBus;
}

function outsideDispute(tag: string): StoryIssue {
  return {
    severity: 'error',
    code: 'tag_outside_dispute',
    message: `Тег «${tag}» вне диспута: сначала нужна строка с # dispute:start:<персонаж>`,
  };
}

/**
 * Применяет команды тегов строки к хранилищу. Все изменения идут одним пакетом
 * (подписчики хранилища получают одно уведомление), события шины рассылаются после
 * пакета — когда состояние уже полностью обновлено.
 * Возвращает проблемы сценария; некорректная команда пропускается, остальные применяются.
 */
export function applyCommands(commands: readonly LineCommand[], context: CommandContext): StoryIssue[] {
  const { store, events } = context;
  const issues: StoryIssue[] = [];
  const pending: (() => void)[] = [];
  const emit = <K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void => {
    pending.push(() => events.emit(type, payload));
  };

  store.batch(() => {
    for (const command of commands) {
      switch (command.kind) {
        case 'speaker':
          // Говорящий — свойство строки, состояние игры не меняет.
          break;
        case 'emotion':
          if (store.state.dispute === null) issues.push(outsideDispute('emotion'));
          else store.setEmotion(command.emotion);
          break;
        case 'conviction': {
          const before = store.state.dispute;
          if (before === null) {
            issues.push(outsideDispute('conviction'));
            break;
          }
          store.changeConviction(command.delta);
          const value = store.state.dispute?.conviction ?? before.conviction;
          if (value !== before.conviction) emit('conviction:changed', { value, delta: value - before.conviction });
          break;
        }
        case 'composure': {
          const before = store.state.dispute;
          if (before === null) {
            issues.push(outsideDispute('composure'));
            break;
          }
          store.changeComposure(command.delta);
          const value = store.state.dispute?.composure ?? before.composure;
          if (value !== before.composure) emit('composure:changed', { value, delta: value - before.composure });
          break;
        }
        case 'xp': {
          // Параметр на краю шкалы (0 или 100) не меняется — и события нет, как у шкал диспута.
          const change = store.changeSkill(command.skill, command.delta);
          if (change.delta !== 0) emit('skill:changed', change);
          break;
        }
        case 'give':
          if (store.giveEvidence(command.evidence)) {
            emit('evidence:given', { evidence: command.evidence });
          } else {
            issues.push({
              severity: 'warning',
              code: 'evidence_duplicate',
              message: `# give:${command.evidence}: улика уже в инвентаре (проверьте условие has() или счётчик посещений)`,
            });
          }
          break;
        case 'take':
          if (store.takeEvidence(command.evidence)) {
            emit('evidence:taken', { evidence: command.evidence });
          } else {
            issues.push({
              severity: 'warning',
              code: 'evidence_missing',
              message: `# take:${command.evidence}: улики нет в инвентаре`,
            });
          }
          break;
        case 'note':
          if (store.addNote(command.note)) emit('note:added', { note: command.note });
          break;
        case 'flag':
          if (store.setFlag(command.flag)) emit('flag:set', { flag: command.flag });
          break;
        case 'disputeStart': {
          const current = store.state.dispute;
          if (current !== null) {
            issues.push({
              severity: 'error',
              code: 'dispute_already_active',
              message: `# dispute:start:${command.opponent}: диспут с «${current.opponent}» ещё не закончен (нет # dispute:end)`,
            });
          }
          store.startDispute(command.opponent);
          emit('dispute:started', { opponent: command.opponent });
          break;
        }
        case 'disputeEnd': {
          if (store.state.dispute === null) {
            issues.push({ severity: 'error', code: 'no_active_dispute', message: '# dispute:end: диспут не идёт' });
            break;
          }
          const ended = store.endDispute();
          emit('dispute:ended', { opponent: ended.opponent, outcome: ended.outcome });
          break;
        }
        case 'ending':
          if (store.reachEnding(command.ending)) emit('ending', { ending: command.ending });
          break;
        case 'sfx':
          emit('sfx', { sound: command.sound });
          break;
      }
    }
  });

  for (const fire of pending) fire();
  return issues;
}
