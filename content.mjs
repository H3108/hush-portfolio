import { loadCatalog } from './lib/catalog.mjs';

export const { site, categories, formats, releases, projects, drafts, showcases } = await loadCatalog();
