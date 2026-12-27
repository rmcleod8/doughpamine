import { instructionVerb } from "../parser";

// Only join lines with a strong continuation cue. Blank lines retain page boundaries.
export function cleanScanText(raw: string): string {
  const output: string[] = [];
  let section = "";
  let canContinue = false;
  let inNumberedStep = false;
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const letterBullet = /^\s*e[ \t]+\S/;
  for (const [index, source] of lines.entries()) {
    let line = source
      .replace(/[\u00ad\u200b\ufeff]/g, "")
      .replace(/[\t \u00a0\u202f]+/g, " ")
      .trim();
    if (!line) {
      if (output.length && output.at(-1)) output.push("");
      canContinue = false;
      continue;
    }
    const bullet = /^(?:[•●◦▪‣☐]\s*|[-*–—]\s+)/u;
    const repeatedMarker =
      (section === "equipment" || section === "ingredients") &&
      letterBullet.test(source) &&
      (letterBullet.test(lines[index - 1] ?? "") ||
        letterBullet.test(lines[index + 1] ?? ""));
    if (repeatedMarker) line = line.replace(/^e\s+/, "");
    const marked = repeatedMarker || bullet.test(line);
    line = line.replace(bullet, "");
    if (!line) continue;
    const numbered = /^(?:\((\d{1,2})\)|(?:step )?(\d{1,2})[.)])\s+(.+)$/i.exec(
      line,
    );
    const heading =
      /^(equipment|ingredients?|directions?|instructions?|method|preparation|steps?|notes?):?$/i.exec(
        line,
      );
    if (heading) {
      inNumberedStep = false;
      section = /^equipment/i.test(line)
        ? "equipment"
        : /^ingredient/i.test(line)
          ? "ingredients"
          : /^note/i.test(line)
            ? "notes"
            : "steps";
    } else if (numbered) {
      const body = numbered[3];
      if (
        section === "ingredients" &&
        !/^step /i.test(line) &&
        !instructionVerb.test(body)
      )
        line = body;
      else {
        section = "steps";
        inNumberedStep = true;
        line = (numbered[1] ?? numbered[2]) + ". " + body;
      }
    }
    if (!heading && !numbered && (marked || line.endsWith(":")))
      inNumberedStep = false;
    const previous = output.at(-1) ?? "";
    const continuation =
      /^(?:until|for|with|into|onto|and|to|over)\s/.test(line) ||
      (/^(?:[a-z]|\d)/.test(line) &&
        /\b(?:the|until|for|with|into|onto|and|at)$/.test(previous));
    if (
      !heading &&
      !marked &&
      !numbered &&
      canContinue &&
      section === "steps" &&
      ((inNumberedStep && /^if\s/i.test(line)) ||
        ((continuation || (inNumberedStep && /^\p{Ll}/u.test(line))) &&
          !/[.!?:;]$/.test(previous)))
    ) {
      output[output.length - 1] += " " + line;
    } else {
      output.push(line);
    }
    canContinue = !heading && !line.endsWith(":");
  }
  return output.join("\n").trim();
}
