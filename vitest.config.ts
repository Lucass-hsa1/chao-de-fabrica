import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['codigo-fonte', 'import', 'module', 'default'] },
  ssr: { resolve: { conditions: ['codigo-fonte', 'import', 'module', 'default'] } },
  test: { include: ['{packages,apps}/*/testes/**/*.test.ts'] },
});
