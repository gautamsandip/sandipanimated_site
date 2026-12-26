import { defineCollection, z } from 'astro:content';

const place = { location: z.string().optional(), lat: z.number().optional(), lon: z.number().optional() };
const common = { draft: z.boolean().default(false), tags: z.array(z.string()).default([]), coverImage: z.string().optional(), coverAlt: z.string().optional() };

export const collections = {
  projects: defineCollection({
    type: 'content',
    schema: z.object({
      ...common,
      title: z.string(),
      short: z.string().optional(), // name used in the quick index
      lead: z.string().optional(), // one-sentence summary
      period: z.string().optional(),
      description: z.string().optional(),
      description2: z.array(z.string()).default([]), // key outcomes
      facts: z.array(z.object({ value: z.string(), label: z.string() })).default([]),
      shape: z.string().default('vortex'), // 3D object, see src/engine/shapes.js
      featured: z.boolean().default(false), // shown on the home page, with the texts below
      homeTitle: z.string().optional(),
      homeText: z.string().optional(),
      homeLink: z.string().optional(),
      homeImage: z.string().optional(),
      homeAlt: z.string().optional(),
      homeCaption: z.string().optional(),
      order: z.number().default(99)
    }).passthrough()
  }),
  experience: defineCollection({
    type: 'content',
    schema: z.object({ ...common, ...place, title: z.string(), company: z.string(), start: z.string().optional(), end: z.string().optional(), summary: z.string().optional() })
  }),
  education: defineCollection({
    type: 'content',
    schema: z.object({ ...common, ...place, degree: z.string(), school: z.string(), start: z.string(), end: z.string().optional(), courses: z.array(z.string()).default([]) })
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
