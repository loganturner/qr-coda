import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// One JSON file per community entry. The payload is the exact text inside the QR code and stays
// opaque here, so the site works with whatever the data-format thread settles on. When the format
// is fixed, `format` names its version and a validator can check the payload against it.
// Entries come from two folders: src/content/entries/ (free, committed) and nonfree/entries/
// (third-party music, gitignored by the repository's `nonfree/` rule). Non-free entries are
// shown by `npm run dev` only; see src/lib/entries.ts.
const entries = defineCollection({
  loader: glob({
    pattern: ['src/content/entries/*.json', 'nonfree/entries/*.json'],
    base: '.',
    generateId: ({ entry }) => entry.split('/').pop()!.replace(/\.json$/, ''),
  }),
  schema: z.object({
    title: z.string().min(1),
    original: z.object({
      title: z.string(),
      composer: z.string(),
      source_url: z.url().optional(),
      license: z.string().describe('SPDX id, "own-work", "permission" or "unknown"'),
    }),
    arranger: z.string(),
    rights_statement: z.boolean().describe('Submitter confirms they may share this arrangement'),
    encoder: z.object({ name: z.string(), version: z.string().optional() }).optional(),
    format: z.string().nullable().default(null),
    kind: z.enum(['song', 'applet', 'test']).default('song'),
    tags: z.array(z.string()).default([]),
    notes_kept: z.number().min(0).max(1).optional(),
    // Drafts appear in `npm run dev` only, never in a production build. Used for entries whose
    // licensing is not settled yet.
    draft: z.boolean().default(false),
    payload: z.string().startsWith('data:'),
  }),
});

export const collections = { entries };
