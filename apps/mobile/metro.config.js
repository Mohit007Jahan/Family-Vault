const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = {
  projectRoot,
  watchFolders: [
    path.resolve(monorepoRoot, 'packages/shared-types'),
    path.resolve(monorepoRoot, 'packages/domain'),
    path.resolve(monorepoRoot, 'packages/crypto'),
    path.resolve(monorepoRoot, 'packages/protocol'),
    path.resolve(monorepoRoot, 'packages/transport'),
    path.resolve(monorepoRoot, 'packages/sync'),
    path.resolve(monorepoRoot, 'packages/storage'),
    path.resolve(monorepoRoot, 'packages/core'),
    path.resolve(monorepoRoot, 'node_modules'),
  ],
  resolver: {
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
      path.resolve(monorepoRoot, 'node_modules'),
    ],
    extraNodeModules: {
      '@babel/runtime': path.resolve(monorepoRoot, 'node_modules/@babel/runtime'),
      'react': path.resolve(monorepoRoot, 'node_modules/react'),
      'react-native': path.resolve(monorepoRoot, 'node_modules/react-native'),
      '@familyvault/shared-types': path.resolve(monorepoRoot, 'packages/shared-types'),
      '@familyvault/domain': path.resolve(monorepoRoot, 'packages/domain'),
      '@familyvault/crypto': path.resolve(monorepoRoot, 'packages/crypto'),
      '@familyvault/protocol': path.resolve(monorepoRoot, 'packages/protocol'),
      '@familyvault/transport': path.resolve(monorepoRoot, 'packages/transport'),
      '@familyvault/sync': path.resolve(monorepoRoot, 'packages/sync'),
      '@familyvault/storage': path.resolve(monorepoRoot, 'packages/storage'),
      '@familyvault/core': path.resolve(monorepoRoot, 'packages/core'),
      'crypto': path.resolve(projectRoot, 'src/crypto-shim.js'),
      'missing-asset-registry-path': path.resolve(monorepoRoot, 'node_modules/react-native/Libraries/Image/AssetRegistry.js'),
    },
  },
  transformer: {
    assetRegistryPath: 'react-native/Libraries/Image/AssetRegistry',
  },
  serializer: {
    getPolyfills: () => require('react-native/rn-get-polyfills')(),
    getModulesRunBeforeMainModule: () => [
      require.resolve('react-native/Libraries/Core/InitializeCore'),
    ],
  },
};

module.exports = config;
