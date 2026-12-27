/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  moduleNameMapper: {
    '^@twiggy/shared$': '<rootDir>/packages/shared/src/index.ts',
    '^@twiggy/validation$': '<rootDir>/packages/validation/src/index.ts',
    '^@twiggy/database$': '<rootDir>/packages/database/src/index.ts',
    '^@twiggy/commerce$': '<rootDir>/packages/commerce/src/index.ts',
    '^@twiggy/mcp$': '<rootDir>/services/mcp/src/index.ts',
    '^@twiggy/agent$': '<rootDir>/services/agent/src/index.ts',
    '^@twiggy/api$': '<rootDir>/services/api/src/app.ts',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: true,
        tsconfig: {
          module: 'ESNext',
          moduleResolution: 'bundler',
          esModuleInterop: true,
          strict: true,
          skipLibCheck: true,
          target: 'ES2022',
        },
      },
    ],
  },
  testTimeout: 30000,
};
