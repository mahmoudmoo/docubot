import { defineConfig } from 'tsup';

// Dual ESM + CJS output: the NestJS API runs as CommonJS, Next.js and the widget consume ESM.
export default defineConfig({
  entry: ['src/index.ts', 'src/bidi.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2023',
});
