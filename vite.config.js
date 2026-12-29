import { defineConfig } from 'vite';
import { promises as fs } from 'node:fs';
import path from 'node:path';

// What the level editor needs from the dev server: the list of models and
// scanned surfaces under public/, and reading and writing levels/<name>.json.
// (Levels live outside public/ so that saving does not reload the page.)
function editorApi() {
  const rootDir = import.meta.dirname, pub = path.join(rootDir, 'public'), levels = path.join(rootDir, 'levels');
  const walk = async (dir, out = []) => {
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p, out);
      else out.push('/' + path.relative(pub, p).split(path.sep).join('/'));
    }
    return out;
  };
  const safe = (name) => (/^[a-z0-9_-]{1,64}$/.test(name || '') ? name : null);
  return {
    name: 'editor-api',
    configureServer(server) {
      server.middlewares.use('/api/editor', async (req, res) => {
        const url = new URL(req.url, 'http://x');
        const send = (code, body, type = 'application/json') => {
          res.statusCode = code;
          res.setHeader('content-type', type);
          res.end(typeof body === 'string' ? body : JSON.stringify(body));
        };
        try {
          // Only the editor's own page may call this.
          if (req.headers['x-editor'] !== '1') return send(403, { error: 'forbidden' });
          if (url.pathname === '/assets') {
            const files = await walk(pub);
            return send(200, {
              models: files.filter((f) => /\.(glb|gltf)$/i.test(f) && !f.startsWith('/character/')).sort(),
              surfaces: files.filter((f) => /^\/assets\/surface\/.*_Diffuse\.jpg$/.test(f)).map((f) => path.basename(f).replace('_Diffuse.jpg', '')).sort(),
              levels: (await fs.readdir(levels).catch(() => [])).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(),
            });
          }
          if (url.pathname === '/level') {
            const name = safe(url.searchParams.get('name'));
            if (!name) return send(400, { error: 'bad name' });
            const file = path.join(levels, name + '.json');
            if (req.method === 'GET') return send(200, await fs.readFile(file, 'utf8'));
            if (req.method === 'PUT') {
              const chunks = [];
              for await (const c of req) chunks.push(c);
              const body = Buffer.concat(chunks).toString('utf8');
              JSON.parse(body);
              await fs.mkdir(levels, { recursive: true });
              await fs.writeFile(file, body);
              return send(200, { ok: true });
            }
          }
          send(404, { error: 'not found' });
        } catch (e) {
          send(500, { error: String(e.message || e) });
        }
      });
    },
  };
}

// One page per tool: L-system plants, the vine, the drying leaf, the earlier
// cell simulation, and the level editor.
export default defineConfig({
  plugins: [editorApi()],
  build: {
    rollupOptions: {
      input: { main: 'index.html', vines: 'vines.html', leaf: 'leaf.html', cells: 'cells.html', editor: 'editor.html' },
    },
  },
});
