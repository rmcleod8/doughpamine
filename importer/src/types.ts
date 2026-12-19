export type Quantity = number | { min: number; max: number } | null;
export interface Measure {
  quantity: Quantity;
  unit: string | null;
  display_quantity?: string;
}
export interface Ingredient extends Measure {
  original: string;
  name: string;
  qualifier?: string;
  optional?: boolean;
  substitutions?: string[];
}
export interface Group {
  group: string;
  items: Ingredient[];
}
export interface Step {
  text: string;
  timer_seconds?: number;
  temperature?: { value: number; unit: "F" | "C" };
}
export const phases = ["prep", "cook", "rest", "total"] as const;
export type Phase = (typeof phases)[number];
export type Timing = Partial<Record<`${Phase}_minutes`, number | null>>;
export interface Recipe {
  schema_version: 1;
  id: string;
  status: "draft" | "published";
  category: string;
  name?: string;
  tags?: string[];
  description?: string;
  yield?: Measure;
  timing?: Timing;
  ingredients?: Group[];
  instructions?: Step[];
  notes?: string[];
  source?: {
    type?: string;
    url?: string | null;
    author?: string | null;
    original_ref?: string;
    airtable_id?: string;
  };
  image?: string | null;
}
export interface Unresolved {
  line: number;
  text: string;
  reason: string;
  group: number;
  item: number;
  step: number;
}
export interface AdapterResult {
  recipe: Recipe;
  originalText: string;
  warnings: string[];
  unresolvedLines: Unresolved[];
}
