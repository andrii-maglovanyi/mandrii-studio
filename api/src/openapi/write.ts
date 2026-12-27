import { writeFile } from 'node:fs/promises';
import { buildOpenApiDocument } from './document.js';

// `npm run openapi -w api`: writes api/openapi.yaml from the routes. The
// contract test fails until the committed file matches (design.md §8).
const target = new URL('../../openapi.yaml', import.meta.url);
const { yaml } = await buildOpenApiDocument();
await writeFile(target, yaml);
console.log(`wrote ${target.pathname}`);
