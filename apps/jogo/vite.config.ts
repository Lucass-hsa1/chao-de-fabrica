import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

// "codigo-fonte" faz o jogo usar o motor direto do src, sem precisar compilar o pacote antes.
export default defineConfig({
  base: './',
  plugins: [preact()],
  resolve: { conditions: ['codigo-fonte', 'module', 'browser', 'development|production'] },
});
