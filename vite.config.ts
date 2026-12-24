import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingleFile = process.env.SINGLE_FILE === '1';

export default defineConfig({
  base: './',
  assetsInclude: ['**/*.oga'],
  plugins: isSingleFile ? [viteSingleFile()] : [],
  build: {
    target: 'es2022',
    assetsInlineLimit: isSingleFile ? 100_000_000 : 4096,
    cssCodeSplit: !isSingleFile,
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: isSingleFile
      ? undefined
      : {
          output: {
            manualChunks(id) {
              if (id.includes('node_modules/three')) return 'vendor-three';
              if (id.includes('node_modules/@supabase')) return 'vendor-supabase';
              return undefined;
            },
          },
        },
  },
});
