import { defineConfig } from 'vite';

// One self-contained IIFE file that site owners embed with a <script> tag.
// It exposes `window.DocuBot.init(...)`.
export default defineConfig({
  build: {
    target: 'es2020',
    lib: {
      entry: 'src/index.ts',
      name: 'DocuBot',
      formats: ['iife'],
      fileName: () => 'widget.js',
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
