/** pnpm content:check — validate all content without writing build output. */
import { checkInventory } from './check-inventory.ts';
import { build } from './build.ts';
import { LANGS } from './load.ts';
const inv = checkInventory();
const r = build(LANGS, false);
const errors = [...inv, ...r.errors];
if (!process.argv.includes('--quiet')) for (const w of r.warnings) console.warn(`warn  ${w}`);
for (const e of errors) console.error(`ERROR ${e}`);
console.log(`${errors.length} error(s), ${r.warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
