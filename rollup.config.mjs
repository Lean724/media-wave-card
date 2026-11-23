import typescript from '@rollup/plugin-typescript';
import resolve from '@rollup/plugin-node-resolve';
import json from '@rollup/plugin-json';
import terser from '@rollup/plugin-terser';
import fs from 'fs';

function copyToRootPlugin() {
  return {
    name: 'copy-to-root',
    writeBundle() {
      if (fs.existsSync('dist/media-wave-card.js')) {
        fs.copyFileSync('dist/media-wave-card.js', 'media-wave-card.js');
        console.log('✓ Copied bundle to media-wave-card.js in root');
      }
    }
  };
}

export default {
  input: 'src/index.ts',
  output: {
    file: 'dist/media-wave-card.js',
    format: 'es',
    inlineDynamicImports: true,
    sourcemap: false
  },
  plugins: [
    resolve(),
    json(),
    typescript({
      tsconfig: './tsconfig.json'
    }),
    terser({
      format: {
        comments: false
      }
    }),
    copyToRootPlugin()
  ]
};
