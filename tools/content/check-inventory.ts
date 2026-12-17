import { loadCast, loadInventory, LANGS } from './load.ts';

export function checkInventory(): string[] {
  const errors: string[] = [];
  for (const lang of LANGS) {
    const inv = loadInventory(lang);
    const cast = loadCast(lang);
    const g = new Set(inv.grammar.map((x) => x.id));
    const d = new Set(inv.domains.map((x) => x.id));
    const f = new Set(inv.functions.map((x) => x.id));
    const c = new Set(cast.characters.map((x) => x.id));
    const seen = new Set<string>();
    for (const gp of inv.grammar) {
      if (!gp.id.startsWith(`${lang}:g:`)) errors.push(`${lang}: grammar id ${gp.id} has wrong prefix`);
      if (seen.has(gp.id)) errors.push(`${lang}: duplicate grammar ${gp.id}`);
      seen.add(gp.id);
    }
    const skillIds = new Set<string>();
    const usedGrammar = new Set<string>();
    for (const s of inv.sections) {
      for (const k of s.skills) {
        if (!k.id.startsWith(`${lang}-`)) errors.push(`${k.id}: wrong language prefix`);
        if (skillIds.has(k.id)) errors.push(`${k.id}: duplicate skill id`);
        skillIds.add(k.id);
        for (const x of k.grammar) { if (!g.has(x)) errors.push(`${k.id}: unknown grammar ${x}`); usedGrammar.add(x); }
        for (const x of k.domains) if (!d.has(x)) errors.push(`${k.id}: unknown domain ${x}`);
        for (const x of k.functions) if (!f.has(x)) errors.push(`${k.id}: unknown function ${x}`);
        for (const x of k.characters) if (!c.has(x)) errors.push(`${k.id}: unknown character ${x}`);
      }
      if (s.id.match(/^s[1-4]$/) && s.skills.length !== 12) errors.push(`${lang} ${s.id}: expected 12 skills, got ${s.skills.length}`);
    }
    for (const gp of inv.grammar) if (!usedGrammar.has(gp.id)) errors.push(`${lang}: grammar ${gp.id} is not taught by any skill`);
  }
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const errs = checkInventory();
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  console.log('inventory OK');
}
