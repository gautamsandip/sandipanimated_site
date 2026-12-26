export const GET = ({ site }: any) => new Response(`User-agent: *\nDisallow: /admin/\nSitemap: ${new URL('sitemap-index.xml', site)}\n`);
