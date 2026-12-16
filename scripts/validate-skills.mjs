/**
 * Validates this repo against the published Convirza tool surface.
 *
 * The monorepo generates surface.json from the running MCP server, so it is the
 * contract: what the server actually registers at the endpoint this plugin points
 * at. Everything here checks the skills against that file, which is why this repo
 * needs no server, no credentials and no checkout of the monorepo to validate.
 *
 * Run: node scripts/validate-skills.mjs
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const fail = (m) => failures.push(m);

const surface = JSON.parse(readFileSync(join(ROOT, 'surface.json'), 'utf8'));
const TOOLS = new Set(surface.tools);

/**
 * v2 tool names are noun-first (calls_search, numbers_setup), so a verb-prefix
 * regex never matches them and every typo passes silently. Derive the domains
 * from the surface itself instead: anything shaped like `<known-domain>_<rest>`
 * is claiming to be a tool and must be one. Self-updating as the surface changes.
 */
const DOMAINS = new Set([...TOOLS].map((n) => n.split('_')[0]));
const CLAIMS_TO_BE_A_TOOL = (id) => DOMAINS.has(id.split('_')[0]) && id.includes('_');

// The plugin must point at the surface it was validated against, or a customer
// gets this guidance aimed at a different set of tools.
const mcp = JSON.parse(readFileSync(join(ROOT, '.mcp.json'), 'utf8'));
const url = mcp.mcpServers?.convirza?.url;
if (url !== surface.endpoint) {
	fail(`.mcp.json points at ${url}, but surface.json describes ${surface.endpoint}`);
}

const SKILLS_DIR = join(ROOT, 'skills');
const dirs = readdirSync(SKILLS_DIR, { withFileTypes: true })
	.filter((e) => e.isDirectory())
	.map((e) => e.name);

if (dirs.length === 0) fail('no skills found');

for (const dir of dirs) {
	const file = join(SKILLS_DIR, dir, 'SKILL.md');
	if (!existsSync(file)) {
		fail(`${dir}: no SKILL.md`);
		continue;
	}
	const text = readFileSync(file, 'utf8');

	const fm = /^---\n([\s\S]*?)\n---/.exec(text);
	if (!fm) {
		fail(`${dir}: no frontmatter`);
		continue;
	}
	const name = /^name:\s*(.+)$/m.exec(fm[1])?.[1]?.trim();
	const description = /^description:\s*([\s\S]+?)(?=\n\w+:|\n*$)/m.exec(fm[1])?.[1]?.trim();

	if (name !== dir) fail(`${dir}: frontmatter name is "${name}", must match the directory`);
	if (!description || description.length < 80) {
		fail(`${dir}: description is ${description?.length ?? 0} chars; needs at least 80 so the model can route to it`);
	}

	// Every markdown file in the skill folder, not just SKILL.md: a skill's README names
	// tools too, and a name that rots there misleads a person rather than the model — which
	// is worse, because nothing downstream will catch it.
	const seen = new Set();
	for (const md of readdirSync(join(SKILLS_DIR, dir)).filter((f) => f.endsWith('.md'))) {
		const body = md === 'SKILL.md' ? text : readFileSync(join(SKILLS_DIR, dir, md), 'utf8');
		for (const [, id] of body.matchAll(/`([a-z][a-z0-9_]*)`/g)) {
			if (seen.has(id) || !CLAIMS_TO_BE_A_TOOL(id)) continue;
			seen.add(id);
			if (!TOOLS.has(id)) fail(`${dir}/${md}: references \`${id}\`, which the server does not register`);
		}
	}

	const used = [...seen].filter((id) => TOOLS.has(id));
	console.log(`  ${dir}: ok — ${used.length} tools referenced`);
}

// SKILL.md only, unlike the check above: coverage means the model has guidance for a
// tool, and a README is written for a person. Naming a tool in prose is not guidance.
const covered = new Set(
	dirs.flatMap((d) => {
		const f = join(SKILLS_DIR, d, 'SKILL.md');
		if (!existsSync(f)) return [];
		return [...readFileSync(f, 'utf8').matchAll(/`([a-z][a-z0-9_]*)`/g)].map(([, id]) => id).filter((id) => TOOLS.has(id));
	}),
);
const uncovered = [...TOOLS].filter((t) => !covered.has(t)).sort();
if (uncovered.length) {
	// A warning, not a failure: the server may register tools no published skill
	// covers yet. It is here so that gap stays visible rather than forgotten.
	console.log(`\n  note: ${uncovered.length} of ${TOOLS.size} tools have no skill guidance:`);
	for (const t of uncovered) console.log(`    - ${t}`);
}

if (failures.length) {
	console.error(`\n${failures.length} problem(s):`);
	for (const f of failures) console.error(`  - ${f}`);
	process.exit(1);
}
console.log('\nAll skills validate against the published surface.');
