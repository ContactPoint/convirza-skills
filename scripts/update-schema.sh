#!/usr/bin/env bash
# Regenerate the GraphQL skill's copy of the schema from graphql-api.
#
# The skill ships the schema so the model reads names instead of guessing them
# or spending round trips on introspection. That copy is only true until the
# API changes, so run this whenever graphql-api's typeDefs.ts does.
#
#   scripts/update-schema.sh [path-to-graphql-api]
#
# Defaults to ../graphql-api. Needs the API built (npm run build) so the
# compiled typeDefs can be imported.

set -euo pipefail

API=${1:-"$(cd "$(dirname "$0")/../.." && pwd)/graphql-api"}
OUT="$(cd "$(dirname "$0")/.." && pwd)/skills/convirza-inference-graphql/schema.graphql"

[ -d "$API" ] || { echo "no graphql-api at $API" >&2; exit 1; }
[ -f "$API/dist/schema/typeDefs.js" ] || {
	echo "$API is not built — run 'npm run build' there first" >&2; exit 1; }

node --input-type=module -e '
import { buildSchema, printSchema } from "'"$API"'/node_modules/graphql/index.js";
import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const td = await import("'"$API"'/dist/schema/typeDefs.js");
const schema = buildSchema(td.typeDefs ?? td.default);
const sha = execSync("git -C '"$API"' rev-parse --short HEAD").toString().trim();

const header = [
  "# The Convirza conversation intelligence schema.",
  "#",
  "# This is the complete contract: every type, field, enum value and input",
  "# shape the API accepts. A name that is not here does not exist, and nothing",
  "# here needs introspecting. Read the descriptions — they carry the traps.",
  "#",
  "# Generated from ContactPoint/graphql-api typeDefs.ts at " + sha + ".",
  "# Regenerate with: scripts/update-schema.sh",
  "", ""
].join("\n");

writeFileSync("'"$OUT"'", header + printSchema(schema) + "\n");
'

echo "wrote $OUT"
git -C "$(dirname "$OUT")" diff --stat -- "$OUT" 2>/dev/null || true
