import type { Step } from "../types";

const time =
  /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi;
const temperature = /(-?\d+(?:\.\d+)?)\s*(?:°\s*|degrees?\s*)?([FC])\b/gi;
const approximate =
  /\b(about|roughly|approximately|around|at least|up to|or until|more than|less than|another)\b|[~≈]/i;
const range = /(?:\d|[¼½¾⅓⅔])\s*(?:°?\s*[FC])?\s*(?:[-–—/]|to|or|and)\s*\d/i;
const fraction = /[¼½¾⅓⅔⅛⅜⅝⅞]|\d\s*[/⁄]\s*\d/;

export function seconds(text: string) {
  const times = [...text.matchAll(time)];
  if (
    times.length !== 1 ||
    range.test(text) ||
    fraction.test(text) ||
    approximate.test(text)
  )
    return;
  const match = times[0];
  const unit = match[2][0].toLowerCase();
  const value =
    Number(match[1]) * (unit === "h" ? 3600 : unit === "m" ? 60 : 1);
  if (value > 0 && Number.isInteger(value) && value <= 31536000) return value;
}

export function step(text: string): Step {
  const item: Step = { text };
  const timer = seconds(text);
  if (timer) item.timer_seconds = timer;
  const temperatures = [...text.matchAll(temperature)];
  if (
    temperatures.length === 1 &&
    !/\d\s*(?:°?\s*[FC])?\s*(?:[-–—/]|to|or)\s*\d+\s*°?\s*[FC]\b/i.test(text) &&
    !approximate.test(text)
  ) {
    const [, value, unit] = temperatures[0];
    if (Number(value) >= -459.67 && Number(value) <= 3000) {
      item.temperature = {
        value: Number(value),
        unit: unit.toUpperCase() as "F" | "C",
      };
    }
  }
  return item;
}
