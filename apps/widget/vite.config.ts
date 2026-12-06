import { defineConfig } from 'vite';

// One self-contained IIFE file that site owners embed with a <script> tag. The entry exports
// nothing, so the bundle defines no global of its own; `boot` sets `window.DocuBot` (open/close).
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
