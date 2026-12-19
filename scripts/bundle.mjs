import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import Ajv from "ajv";
import standalone from "ajv/dist/standalone/index.js";

mkdirSync(".build", { recursive: true });
// Compile trusted schema at build time. The browser never needs unsafe-eval.
const schema = JSON.parse(
  readFileSync("schemas/recipe.v1.schema.json", "utf8"),
);
const ajv = new Ajv({
  allErrors: true,
  code: { source: true },
  strictRequired: false,
});
const validate = ajv.compile(schema);
writeFileSync(".build/validator.cjs", standalone.default(ajv, validate));
writeFileSync(
  ".build/validator.d.cts",
  'import type {ValidateFunction} from "ajv"; declare const validate: ValidateFunction; export = validate;\n',
);
if (!process.argv.includes("--schema-only")) {
  await build({
    entryPoints: ["importer/src/index.ts"],
    outfile: ".build/import.js",
    bundle: true,
    target: ["es2021", "safari16"],
    minify: true,
    legalComments: "eof",
  });
}
