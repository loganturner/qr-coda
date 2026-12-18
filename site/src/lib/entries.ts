import { getCollection } from 'astro:content';

// Drafts and anything under nonfree/ show in `npm run dev` only, never in a production build.
export const isNonfree = (filePath?: string) => !!filePath && /(^|\/)nonfree\//.test(filePath);
export const visibleEntries = () =>
  getCollection('entries', (e) => import.meta.env.DEV || (!e.data.draft && !isNonfree(e.filePath)));
