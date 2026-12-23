import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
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
  await build({
    entryPoints: ["importer/src/ocr/entry.ts"],
    outfile: ".build/ocr/entry.js",
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2021", "safari16"],
    minify: true,
    legalComments: "eof",
  });
  const ocr = ".build/ocr/7.0.0";
  mkdirSync(ocr, { recursive: true });
  copyFileSync(
    "node_modules/tesseract.js/dist/worker.min.js",
    `${ocr}/worker.min.js`,
  );
  copyFileSync(
    "node_modules/tesseract.js/LICENSE.md",
    `${ocr}/tesseract-LICENSE.txt`,
  );
  copyFileSync(
    "node_modules/tesseract.js-core/LICENSE",
    `${ocr}/core-LICENSE.txt`,
  );
  for (const name of [
    "tesseract-core-lstm.wasm.js",
    "tesseract-core-simd-lstm.wasm.js",
    "tesseract-core-relaxedsimd-lstm.wasm.js",
  ])
    copyFileSync(`node_modules/tesseract.js-core/${name}`, `${ocr}/${name}`);
  const digest = createHash("sha256")
    .update(readFileSync("vendor/ocr/eng.traineddata.gz"))
    .digest("hex");
  if (
    digest !==
    "f1c22599ed6fd3eb821d87fdb43e09f98b61179a4abe38c43cfca2cdcb9f5ec2"
  )
    throw Error("Unexpected English OCR model");
  copyFileSync(
    "node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt",
    `${ocr}/worker.min.js.LICENSE.txt`,
  );
  copyFileSync("vendor/ocr/eng.traineddata.gz", `${ocr}/eng.traineddata.gz`);
  copyFileSync(
    "vendor/ocr/tessdata-fast-LICENSE.txt",
    `${ocr}/tessdata-fast-LICENSE.txt`,
  );
}
