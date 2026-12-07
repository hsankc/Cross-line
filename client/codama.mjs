// Generates the TypeScript client (for @solana/kit) from the Anchor IDL.
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFromRoot } from 'codama';
import { rootNodeFromAnchor } from '@codama/nodes-from-anchor';
import { renderVisitor } from '@codama/renderers-js';

const idl = JSON.parse(readFileSync(new URL('../idl/crossline.json', import.meta.url), 'utf8'));
const codama = createFromRoot(rootNodeFromAnchor(idl));
// fileURLToPath decodes non-ASCII folder names (URL.pathname would keep them percent-encoded).
await codama.accept(renderVisitor(fileURLToPath(new URL('./gen', import.meta.url))));
rmSync(new URL('./gen/package.json', import.meta.url), { force: true });
console.log('client generated');
