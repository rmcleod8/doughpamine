import { test, expect } from "vitest";
import sample from "../../tests/fixtures/sprinkle-cookies.json";
import { handoff } from "../src/submission";
import { validated } from "../src/validator";

const repo = "rmcleod8/doughpamine";
const recipe = validated(sample);
test("prefill is reversible, even with Markdown and comment delimiters", () => {
  const text = "\x60\x60\x60\n<!-- /doughpamine:recipe --> & #? ☕";
  const result = handoff(repo, { ...recipe, notes: [text] });
  const url = new URL(result.prefilled!);
  expect(url.origin + url.pathname).toBe(
    "https://github.com/" + repo + "/issues/new",
  );
  expect(url.searchParams.get("body")).toBe(result.body);
  expect(result.body.match(/<!--/g)).toHaveLength(2);
  const payload = JSON.parse(result.body.split("\n")[2]);
  expect(payload).toEqual({
    version: 1,
    operation: "create",
    recipe: { ...recipe, notes: [text] },
  });
  expect(result.blank).not.toContain("body=");
});
test("original sharing is opt-in, updates require revision, long URLs provide a fallback", () => {
  expect(handoff(repo, recipe).body).not.toContain("original_text");
  const large = handoff(repo, recipe, undefined, "long input ".repeat(1000));
  expect(large.prefilled).toBeNull();
  expect(large.body).toContain('"approve_original":true');
  expect(handoff(repo, recipe, "c".repeat(64)).body).toContain(
    '"operation":"update"',
  );
  expect(() => handoff(repo, recipe, "bad")).toThrow();
  expect(() => handoff(repo, recipe, undefined, "☕".repeat(21000))).toThrow(
    "60,000 bytes",
  );
});
