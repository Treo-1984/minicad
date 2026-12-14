import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // .claude/ peut contenir d'autres copies de travail du projet (worktrees) :
    // on ne teste que celle-ci.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
});
