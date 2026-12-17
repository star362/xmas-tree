import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function rewriteThreeImports(code: string, relFilePosix: string): string {
  const dir = path.posix.dirname(relFilePosix);
  let relToCore = path.posix.relative(dir, 'build/three.module.js');
  if (!relToCore.startsWith('.')) {
    relToCore = './' + relToCore;
  }
  return code
    .replace(/from\s+['"]three['"]/g, `from '${relToCore}'`)
    .replace(/import\s+['"]three['"]/g, `import '${relToCore}'`);
}

function copyThreeSubdir(srcRoot: string, dstRoot: string, relDirPosix: string): void {
  const srcDir = path.join(srcRoot, relDirPosix);
  if (!fs.existsSync(srcDir)) return;
  const dstDir = path.join(dstRoot, relDirPosix);
  fs.mkdirSync(dstDir, {recursive: true});
  for (const entry of fs.readdirSync(srcDir, {withFileTypes: true})) {
    const childRelPosix = path.posix.join(relDirPosix, entry.name);
    if (entry.isDirectory()) {
      copyThreeSubdir(srcRoot, dstRoot, childRelPosix);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      const raw = fs.readFileSync(path.join(srcRoot, childRelPosix), 'utf8');
      const rewritten =
        childRelPosix === 'build/three.module.js'
          ? raw
          : rewriteThreeImports(raw, childRelPosix);
      fs.writeFileSync(path.join(dstRoot, childRelPosix), rewritten, 'utf8');
    }
  }
}

export default defineConfig(() => {
  const threeRoot = path.resolve(__dirname, 'node_modules/three');

  return {
    plugins: [
      {
        name: 'serve-and-preserve-static-three-html',
        enforce: 'pre',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const rawUrl = (req.url || '').split('?')[0];
            if (rawUrl.startsWith('/__local_three/')) {
              const relPosix = rawUrl.slice('/__local_three/'.length);
              const absFile = path.resolve(threeRoot, relPosix);
              if (
                absFile.startsWith(threeRoot) &&
                fs.existsSync(absFile) &&
                fs.statSync(absFile).isFile()
              ) {
                const raw = fs.readFileSync(absFile, 'utf8');
                const out =
                  relPosix === 'build/three.module.js'
                    ? raw
                    : rewriteThreeImports(raw, relPosix);
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'public, max-age=3600');
                res.end(out);
                return;
              }
            }
            next();
          });
        },
        resolveId(source: string) {
          if (source === 'three') {
            return {
              id: 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
              external: true,
            };
          }
          if (source.startsWith('three/addons/')) {
            return {
              id: source.replace(
                'three/addons/',
                'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/',
              ),
              external: true,
            };
          }
          return null;
        },
      },
      react(),
      tailwindcss(),
      // Copies src/assets and self-contained Three.js mirror into dist/ so both
      // Cloud Run preview (even behind networks blocking jsDelivr) and standalone
      // index.html work seamlessly.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          if (fs.existsSync(distDir)) {
            // Preserve index.html verbatim as a true single-file static HTML
            const rawIndex = path.resolve(__dirname, 'index.html');
            if (fs.existsSync(rawIndex)) {
              fs.copyFileSync(rawIndex, path.resolve(distDir, 'index.html'));
            }
            // Vendor self-contained Three.js ESM files for same-origin Cloud Run loading
            if (fs.existsSync(threeRoot)) {
              const dstThree = path.resolve(distDir, '__local_three');
              copyThreeSubdir(threeRoot, dstThree, 'build');
              for (const sub of [
                'examples/jsm/controls',
                'examples/jsm/postprocessing',
                'examples/jsm/shaders',
                'examples/jsm/environments',
                'examples/jsm/objects',
                'examples/jsm/materials',
                'examples/jsm/math',
                'examples/jsm/utils',
              ]) {
                copyThreeSubdir(threeRoot, dstThree, sub);
              }
            }
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
