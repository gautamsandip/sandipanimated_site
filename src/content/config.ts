import { defineCollection, z } from 'astro:content';
import { CATEGORIES } from '../lib/categories';

const place = { location: z.string().optional(), lat: z.number().optional(), lon: z.number().optional() };
const common = { draft: z.boolean().default(false), tags: z.array(z.string()).default([]), coverImage: z.string().optional(), coverAlt: z.string().optional(), coverCaption: z.string().optional() };

export const collections = {
  projects: defineCollection({
    type: 'content',
    schema: z.object({
      ...common,
      title: z.string(),
      short: z.string().optional(), // name used in the quick index
      lead: z.string().optional(), // one-sentence summary, also used on project cards
      period: z.string().optional(),
      description: z.string().optional(), // shown under Objective
      team: z.string().optional(), // for team projects, says who did the work below
      description2: z.array(z.string()).default([]), // shown under Contribution
      categories: z.array(z.enum(CATEGORIES)).default([]),
      facts: z.array(z.object({ value: z.string(), label: z.string() })).default([]),
      shape: z.string().default('vortex'), // 3D object, see src/engine/shapes.js
      featured: z.boolean().default(false), // shown on the home page
      order: z.number().default(99)
    }).passthrough()
  }),
  experience: defineCollection({
    type: 'content',
    schema: z.object({ ...common, ...place, title: z.string(), company: z.string(), start: z.string().optional(), end: z.string().optional(), summary: z.string().optional(), brief: z.array(z.string()).default([]), project: z.string().optional() })
  }),
  education: defineCollection({
    type: 'content',
    schema: z.object({ ...common, ...place, degree: z.string(), school: z.string(), start: z.string(), end: z.string().optional(), courses: z.array(z.string()).default([]), note: z.string().optional() })
  }),
  news: defineCollection({
    type: 'content',
    schema: z.object({ ...common, ...place, title: z.string(), date: z.string(), description: z.string().optional() }).passthrough()
  }),
  blog: defineCollection({
    type: 'content',
    schema: z.object({ ...common, title: z.string(), date: z.string(), description: z.string().optional() })
  })
};
