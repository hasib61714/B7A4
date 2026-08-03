import type { Config } from 'jest';

const config: Config = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        // 151002 warns that Node16 module resolution "needs" isolatedModules.
        // Enabling it makes ts-jest emit ESM-flavoured output that breaks the
        // Prisma client's dynamic imports inside Jest's CommonJS VM, so the
        // full-program transpile is kept and the advisory is silenced.
        diagnostics: { ignoreCodes: [151002] },
      },
    ],
  },
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  // `rewriteRelativeImportExtensions` turns the Prisma client's `./x.ts`
  // imports into `./x.js`; map them back to the TypeScript sources on disk.
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/generated/**',
    '!src/docs/**',
    '!src/server.ts',
  ],
  coverageDirectory: 'coverage',
  testTimeout: 30_000,
  // Integration tests share one database; keep them serial.
  maxWorkers: 1,
  verbose: true,
};

export default config;
