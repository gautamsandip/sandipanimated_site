import rss from '@astrojs/rss';
import site from '@/data/site.json';
import { news, posts } from '@/lib/content';
export async function GET(ctx: any) {
  const items = [...(await news()).map((e) => ({ e, p: 'news' })), ...(await posts()).map((e) => ({ e, p: 'blog' }))];
  return rss({ title: site.name, description: site.intro, site: ctx.site, items: items.map(({ e, p }) => ({ title: e.data.title, description: e.data.description, pubDate: new Date(e.data.date), link: `/${p}/${e.slug}/` })) });
}
