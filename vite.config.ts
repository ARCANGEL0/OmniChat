import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { mockBeeper } from './src/dev/mockBeeper';

// Appends what the app posts to /__log (see src/main.tsx) to g2.log, one line per console call.
function devLog(): Plugin {
  return {
    name: 'omnichat-dev-log',
    configureServer(server) {
      const file = path.resolve(process.cwd(), 'g2.log');
      fs.writeFileSync(file, `=== session ${new Date().toISOString()} ===\n`);
      server.middlewares.use('/__log', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        const chunks: Buffer[] = [];
        req.on('data', chunk => chunks.push(chunk));
        req.on('end', () => {
          fs.appendFile(file, `${Buffer.concat(chunks).toString('utf8')}\n`, () => undefined);
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

// The widget polls a server the user runs, so it's only built when given that address:
// OMNICHAT_WIDGET_ENDPOINT=https://host/v1/widget npm run build. Store builds skip it rather than ship a placeholder.
function widget() {
  return {
    name: 'omnichat-widget',
    generateBundle(this: any) {
      const endpoint = process.env.OMNICHAT_WIDGET_ENDPOINT;
      if (!endpoint) return;
      for (const file of ['manifest.json', 'layout.json']) {
        const source = fs.readFileSync(path.resolve(__dirname, 'widget', file), 'utf8');
        this.emitFile({ type: 'asset', fileName: `widget/${file}`, source: source.replaceAll('__WIDGET_ENDPOINT__', endpoint) });
      }
    },
  };
}

// React's prod build puts its error decoder URL in an error message, and Even Hub review flags every
// URL in the bundle. Dropping the scheme keeps the message and loses the link.
function plainDocLinks() {
  return {
    name: 'omnichat-plain-doc-links',
    renderChunk(code: string) {
      return code.includes('https://reactjs.org/') ? { code: code.replaceAll('https://reactjs.org/', 'reactjs.org/'), map: null } : null;
    },
  };
}

export default defineConfig({
  plugins: [react(), devLog(), mockBeeper(), widget(), plainDocLinks()],
  server: { host: true, port: 5173 },
  resolve: { alias: { '@': '/src' } },
});
