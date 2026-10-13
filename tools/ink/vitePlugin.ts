import path from 'node:path';
import type { Plugin } from 'vite';
import { compileInk, formatInkMessage, writeIfChanged } from './compile.ts';
import { DEFAULT_ENTRY, STORY_OUTPUT } from './paths.ts';

/**
 * Пересборка сюжета в режиме разработки: при старте и при любом изменении .ink
 * компилирует ink/main.ink в src/generated/story.json и перезагружает страницу.
 * Ошибки компиляции показываются в оверлее Vite. В продакшен-сборке плагин не
 * участвует: `npm run build` сначала вызывает `ink:build`.
 */
export function inkStoryPlugin(): Plugin {
  return {
    name: 'plintus-ink-story',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root;
      const output = path.resolve(root, STORY_OUTPUT);

      const rebuild = (): void => {
        const result = compileInk(DEFAULT_ENTRY, { rootDir: root });
        const report = result.messages.map(formatInkMessage).join('\n');
        if (!result.ok) {
          server.config.logger.error(`[ink] ${report}`);
          server.ws.send({
            type: 'error',
            err: { message: `Ошибка сборки сюжета\n${report}`, stack: '', plugin: 'plintus-ink-story' },
          });
          return;
        }
        if (report !== '') server.config.logger.warn(`[ink] ${report}`);
        if (writeIfChanged(output, result.json)) {
          server.config.logger.info('[ink] сюжет пересобран', { timestamp: true });
          server.ws.send({ type: 'full-reload' });
        }
      };

      rebuild();
      server.watcher.add(path.resolve(root, 'ink'));
      const onFileEvent = (file: string): void => {
        if (file.endsWith('.ink')) rebuild();
      };
      server.watcher.on('add', onFileEvent);
      server.watcher.on('change', onFileEvent);
      server.watcher.on('unlink', onFileEvent);
    },
  };
}
