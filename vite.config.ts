/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages: сайт лежит в подпапке /fortnite-tactical-planner/
  base: '/fortnite-tactical-planner/',
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // библиотеки отдельно от кода приложения: каждый чанк < 500 kB, кэш переживает правки приложения
        codeSplitting: {
          groups: [
            { name: 'konva', test: /node_modules[\\/](konva|react-konva)/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  test: { environment: 'node' },
});
