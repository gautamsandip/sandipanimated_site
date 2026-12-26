import { getCollection } from 'astro:content';

const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NAME = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Accepts "2024-08", "2025-11-23", "Aug 2024", "August 3, 2025" and "2020"
export function when(v?: string) {
  const s = (v ?? '').trim();
  if (/present/i.test(s)) return 9e6;
  let m = s.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (m) return +m[1] * 372 + (+(m[2] ?? 1) - 1) * 31 + +(m[3] ?? 1);
  m = s.match(/([a-z]{3})[a-z]*\.?\s*(\d{1,2})?,?\s*(\d{4})/i);
  if (m) return +m[3] * 372 + Math.max(0, M.indexOf(m[1].toLowerCase())) * 31 + +(m[2] ?? 1);
  return +(s.match(/\d{4}/)?.[0] ?? 0) * 372;
}
export function pretty(v?: string) {
  const m = (v ?? '').match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  return m ? `${NAME[+m[2] - 1]} ${m[3] ? `${+m[3]}, ` : ''}${m[1]}` : v ?? '';
}
export const span = (a?: string, b?: string) => [pretty(a), pretty(b)].filter(Boolean).join(' – ');

const live = (e: any) => !e.data.draft;
export const projects = async () => (await getCollection('projects', live)).sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
export const experience = async () => (await getCollection('experience', live)).sort((a, b) => when(b.data.start) - when(a.data.start));
export const education = async () => (await getCollection('education', live)).sort((a, b) => when(b.data.start) - when(a.data.start));
export const news = async () => (await getCollection('news', live)).sort((a, b) => when(b.data.date) - when(a.data.date));
const hasPosts = Object.keys(import.meta.glob('../content/blog/*.{md,mdx}')).length > 0;
export const posts = async () => (hasPosts ? await getCollection('blog', live) : []).sort((a, b) => when(b.data.date) - when(a.data.date));
