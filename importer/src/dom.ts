export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const target = document.getElementById(id);
  if (!target) throw Error("Missing editor element " + id);
  return target as T;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function box(className: string, ...children: (Node | string)[]) {
  const node = el("div", className);
  node.append(...children);
  return node;
}
export function button(
  text: string,
  onClick: () => void,
  classes = "",
  label?: string,
) {
  const node = el("button", classes, text);
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  node.addEventListener("click", onClick);
  return node;
}
export function details(title: string, ...children: Node[]) {
  const d = el("details");
  d.append(el("summary", "", title), ...children);
  return d;
}

export function field(
  label: string,
  value: string | number | null | undefined,
  change: (text: string) => void,
  options: {
    area?: number;
    mode?: "decimal" | "numeric";
    placeholder?: string;
    readOnly?: boolean;
  } = {},
) {
  const control = options.area ? el("textarea") : el("input");
  control.value = value == null ? "" : String(value);
  control.autocomplete = "off";
  control.readOnly = !!options.readOnly;
  control.placeholder = options.placeholder ?? "";
  if (options.mode) control.inputMode = options.mode;
  if (control instanceof HTMLTextAreaElement) control.rows = options.area!;
  control.addEventListener("input", () => change(control.value));
  const wrapper = el("label", "field", label);
  wrapper.append(control);
  return { wrapper, control };
}
export function select(
  label: string,
  choices: string[][],
  value: string,
  change: (value: string) => void,
) {
  const control = el("select");
  for (const [key, name] of choices) control.add(new Option(name, key));
  control.value = value;
  control.addEventListener("change", () => change(control.value));
  const wrapper = el("label", "field", label);
  wrapper.append(control);
  return { wrapper, control };
}
export function check(
  label: string,
  checked: boolean,
  change: (value: boolean) => void,
) {
  const input = el("input");
  input.type = "checkbox";
  input.checked = checked;
  input.addEventListener("change", () => change(input.checked));
  const wrapper = el("label", "check");
  wrapper.append(input, label);
  return wrapper;
}
export function notice(lines: string[]) {
  const list = el("ul", "notice");
  list.append(...lines.map((line) => el("li", "", line)));
  return list;
}
export function fail(message: string) {
  const error = byId("error");
  error.hidden = false;
  error.textContent = message;
  error.focus();
}
export function stage(
  id: "paste" | "resolve" | "review" | "preview",
  title: string,
) {
  for (const candidate of ["paste", "resolve", "review", "preview"])
    byId(candidate).hidden = candidate !== id;
  byId("error").hidden = true;
  const index = id === "paste" ? 0 : id === "preview" ? 2 : 1;
  document.querySelectorAll(".progress li").forEach((item, i) => {
    if (i === index) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  const heading = byId("importer").querySelector("h1")!;
  heading.textContent = title;
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
export function copy(text: string, status: HTMLElement) {
  if (!navigator.clipboard) {
    status.textContent = "Select and copy the text below.";
    return;
  }
  navigator.clipboard.writeText(text).then(
    () => {
      status.textContent = "Copied.";
    },
    () => {
      status.textContent =
        "Clipboard unavailable. Select and copy the text below.";
    },
  );
}
