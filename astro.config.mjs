import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import fs from 'node:fs';

const settings = JSON.parse(fs.readFileSync('./src/data/site.json', 'utf8'));

export default defineConfig({
  // Netlify provides URL at build time, so links and the sitemap use your real address
  site: process.env.URL || settings.url,
  output: 'static',
  integrations: [mdx(), sitemap({ filter: (page) => !page.includes('/admin') })],
  vite: { build: { chunkSizeWarningLimit: 900 } }
});
