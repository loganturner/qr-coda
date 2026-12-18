import { getCollection } from 'astro:content';

// Drafts show in `npm run dev` only, never in a production build.
export const visibleEntries = () =>
  getCollection('entries', (e) => import.meta.env.DEV || !e.data.draft);
