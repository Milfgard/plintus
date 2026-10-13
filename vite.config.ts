import { defineConfig } from 'vitest/config';
import { inkStoryPlugin } from './tools/ink/vitePlugin.ts';

export default defineConfig({
  // Относительные адреса: dist/ открывается с любого статического хостинга и из любой подпапки.
  base: './',
  plugins: [inkStoryPlugin()],
  build: {
    // Арт (assets/**, через import.meta.glob в src/render/assets.ts) и шрифты — всегда отдельными
    // файлами с хешем в имени: Pixi и <img> грузят их по адресу, base64 в бандле не нужен.
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        // gsap и inkjs — отдельным чанком: его кэш в браузере переживает изменения кода игры.
        // Pixi остаётся на штатном разбиении: свои рендереры и воркеры он грузит лениво.
        codeSplitting: {
          groups: [{ name: 'libs', test: /node_modules[\\/](gsap|inkjs)[\\/]/ }],
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
