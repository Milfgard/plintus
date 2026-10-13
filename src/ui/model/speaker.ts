import { CHARACTERS, type CharacterInfo, type SpeakerId } from '../../data/characters';
import type { SkillId } from '../../data/skills';

export interface SpeakerView {
  readonly id: SpeakerId;
  readonly kind: CharacterInfo['kind'];
  /** Подпись над репликой; у рассказчика её нет. */
  readonly name: string | null;
  /** Навык внутреннего голоса — задаёт цвет и курсив. */
  readonly skill: SkillId | null;
  /** Прямая речь: как в книге, начинается с тире. */
  readonly speech: boolean;
}

/**
 * Как показывать говорящего. Рассказчик — без подписи, протокольным текстом;
 * жилец и тараканы — с именем и тире прямой речи; голоса навыков — курсивом
 * в цвете навыка с подписью вида «Логика».
 */
export function speakerView(id: SpeakerId): SpeakerView {
  const info = CHARACTERS[id];
  switch (info.kind) {
    case 'narrator':
      return { id, kind: info.kind, name: null, skill: null, speech: false };
    case 'voice':
      return { id, kind: info.kind, name: info.name, skill: info.skill, speech: false };
    case 'hero':
    case 'philosopher':
      return { id, kind: info.kind, name: info.name, skill: null, speech: true };
  }
}
