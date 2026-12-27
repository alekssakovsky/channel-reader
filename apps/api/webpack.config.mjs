import { resolve } from 'node:path';
import manifest from '../../package.json' with { type: 'json' };

const apiConfig = resolve(import.meta.dirname, 'tsconfig.json');

/** @type {import('webpack').Configuration} */
export default {
  mode: 'production',
  target: 'node24',
  entry: resolve(import.meta.dirname, 'server.ts'),
  output: {
    path: resolve(import.meta.dirname, '../../dist/api'),
    filename: 'server.cjs',
    clean: true,
  },
  resolve: {
    extensions: ['.ts', '.js'],
    tsconfig: resolve(import.meta.dirname, '../../tsconfig.base.json'),
  },
  module: {
    rules: [{
      test: /\.ts$/,
      exclude: /node_modules/,
      loader: 'ts-loader',
      options: { configFile: apiConfig },
    }],
  },
  externalsType: 'commonjs',
  externals: Object.keys(manifest.dependencies),
  optimization: { minimize: false },
};
