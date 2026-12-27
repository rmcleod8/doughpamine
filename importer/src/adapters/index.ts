import { isAlias, isMap, isNode, isScalar, parseDocument, visit } from "yaml";
import type { AdapterResult } from "../types";
import { parseText } from "../parser";
import { bytes, maxBytes, validated } from "../validator";

export type Format = "auto" | "text" | "json" | "yaml";

function structured(text: string, isJSON: boolean) {
  try {
    if (isJSON) JSON.parse(text); // require JSON syntax before the duplicate-key check
    const doc = parseDocument(text, {
      schema: isJSON ? "json" : "core",
      uniqueKeys: true,
      merge: false,
      resolveKnownTags: false,
      prettyErrors: false,
      strict: true,
    });
    if (
      doc.errors.length ||
      doc.warnings.length ||
      doc.directives.yaml.explicit
    )
      throw Error();
    let count = 0;
    visit(doc, (_, node, path) => {
      if (
        ++count > 12000 ||
        path.length > 48 ||
        isAlias(node) ||
        (isNode(node) && (node.anchor || node.tag))
      )
        throw Error();
      if (isMap(node)) {
        for (const pair of node.items) {
          if (
            !isScalar(pair.key) ||
            typeof pair.key.value !== "string" ||
            ["__proto__", "constructor", "prototype", "<<"].includes(
              pair.key.value,
            )
          )
            throw Error();
        }
      }
    });
    return doc.toJS({ maxAliasCount: 0 });
  } catch {
    throw Error(
      "Check the format, duplicate keys and nesting. YAML tags, anchors and aliases are not allowed.",
    );
  }
}

export function inputFormat(originalText: string, format: Format) {
  if (format === "auto") {
    return /^\s*[{[]/.test(originalText)
      ? "json"
      : /^(?:schema_version\s*:|---\s*$)/m.test(originalText)
        ? "yaml"
        : "text";
  }
  return format;
}

export function adapt(
  originalText: string,
  format: Format = "auto",
): AdapterResult {
  if (!originalText.trim()) throw Error("Paste a recipe first.");
  if (bytes(originalText) > maxBytes) throw Error("Paste at most 128 KiB.");
  format = inputFormat(originalText, format);
  if (format === "text") return parseText(originalText);
  const recipe = validated(structured(originalText, format === "json"));
  return { recipe, originalText, warnings: [], unresolvedLines: [] };
}
