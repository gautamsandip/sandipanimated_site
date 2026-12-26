import site from '@/data/site.json';
import { projects, experience, education, news, posts } from '@/lib/content';
const text = (s = '') => s.replace(/<[^>]+>/g, ' ').replace(/[#*_`>|-]+/g, ' ').replace(/\s+/g, ' ').slice(0, 6000);
export async function GET() {
  const out = [
    ...(await projects()).map((e) => ({ kind: 'Project', title: e.data.title, tags: e.data.tags.join(' '), text: text([e.data.lead, e.data.categories.join(' '), e.data.description, e.data.description2.join(' '), e.body].join(' ')), href: `/projects/${e.slug}/` })),
    ...(await experience()).map((e) => ({ kind: 'Experience', title: `${e.data.title}, ${e.data.company}`, tags: e.data.tags.join(' '), text: text(`${e.data.summary} ${e.data.location} ${e.body}`), href: `/experience/${e.slug}/` })),
    ...(await education()).map((e) => ({ kind: 'Education', title: e.data.degree, tags: e.data.courses.join(' '), text: `${e.data.school} ${e.data.location}`, href: '/experience/#education' })),
    ...(await news()).map((e) => ({ kind: 'News', title: e.data.title, tags: e.data.tags.join(' '), text: text(`${e.data.location} ${e.data.description} ${e.body}`), href: `/news/${e.slug}/` })),
    ...(await posts()).map((e) => ({ kind: 'Blog', title: e.data.title, tags: e.data.tags.join(' '), text: text(`${e.data.description} ${e.body}`), href: `/blog/${e.slug}/` })),
    ...site.skills.map((s) => ({ kind: 'Skill', title: s.title, tags: s.items.join(' '), text: '', href: '/#skills' }))
  ];
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
}
