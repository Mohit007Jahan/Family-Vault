/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@familyvault/shared-types$': '<rootDir>/packages/shared-types/src/index.ts',
    '^@familyvault/domain$': '<rootDir>/packages/domain/src/index.ts',
    '^@familyvault/crypto$': '<rootDir>/packages/crypto/src/index.ts',
    '^@familyvault/protocol$': '<rootDir>/packages/protocol/src/index.ts',
    '^@familyvault/transport$': '<rootDir>/packages/transport/src/index.ts',
    '^@familyvault/sync$': '<rootDir>/packages/sync/src/index.ts',
    '^@familyvault/storage$': '<rootDir>/packages/storage/src/index.ts',
    '^@familyvault/core$': '<rootDir>/packages/core/src/index.ts',
  },
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.base.json',
      },
    ],
  },
};
