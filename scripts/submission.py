"""Pure submission checks and isolated preview. Issue data is never executable."""

import re
import shutil
import tempfile
from copy import deepcopy
from dataclasses import dataclass
from pathlib import Path

import yaml

from publisher.build import CONFIG, build
from publisher.data import Invalid, bounded, collection, load_text, recipe_path, revision, validate
from scripts.check_site import check_site

OPEN = "<!-- doughpamine:recipe:v1 -->"
CLOSE = "<!-- /doughpamine:recipe -->"
FENCE = chr(96) * 3
MAX_BODY = 60_000

MESSAGES = {
    "invalid": "Check the versioned JSON, file references and recipe fields in the importer. "
    "Copy the complete issue body from the preview. The limit is 60,000 bytes.",
    "stale": "The recipe changed on main. Reopen the latest recipe, reapply your changes and submit a new issue.",
    "exists": "This recipe ID already exists. Edit the current recipe or choose another ID.",
    "missing": "The recipe to update was not found. Reload it from the latest cookbook.",
    "same": "These changes are already on main.",
    "source": "Original text needs explicit permission and cannot overwrite an existing source.",
    "conflict": "This issue or recipe already has a different branch or pull request. "
    "Ask the maintainer to review it before retrying.",
    "moved": "Main or the issue changed during review. A maintainer can retry from the Import recipe workflow.",
    "failed": "Processing stopped. A maintainer can check the private workflow run and retry this issue.",
}


class Rejected(Exception):
    def __init__(self, code):
        super().__init__(MESSAGES[code])
        self.code = code


def parse_payload(body):
    """Accept exactly one fenced JSON block. Ignore issue form headings and prose."""
    if not isinstance(body, str):
        raise Invalid("Missing issue body.")
    lines = bounded(body, MAX_BODY).replace("\r\n", "\n").split("\n")
    if lines.count(OPEN) != 1 or lines.count(CLOSE) != 1:
        raise Invalid("Expected one recipe payload.")
    start, end = lines.index(OPEN), lines.index(CLOSE)
    if end - start < 4 or lines[start + 1] != FENCE + "json" or lines[end - 1] != FENCE:
        raise Invalid("Malformed recipe block.")
    data = load_text("\n".join(lines[start + 2 : end - 1]), as_json=True)
    if not isinstance(data, dict) or type(data.get("version")) is not int or data["version"] != 1:
        raise Invalid("Unknown submission version.")
    allowed = {"version", "recipe", "operation"}
    if data.get("operation") == "update":
        allowed.add("base_revision")
        base = data.get("base_revision")
        if not isinstance(base, str) or not re.fullmatch("[a-f0-9]{64}", base):
            raise Invalid("Missing revision.")
    elif data.get("operation") != "create":
        raise Invalid("Unknown submission operation.")
    if "original_text" in data or "approve_original" in data:
        original = data.get("original_text")
        if (
            not isinstance(original, str)
            or not original.strip()
            or data.get("approve_original") is not True
        ):
            raise Rejected("source")
        allowed.update({"original_text", "approve_original"})
    if set(data) != allowed:
        raise Invalid("Missing or unknown submission fields.")
    validate(data["recipe"])
    return data


@dataclass(frozen=True)
class Change:
    slug: str
    verb: str
    files: dict[str, str | None]

    def tree(self):
        return [
            {
                "path": path,
                "type": "blob",
                "mode": "100644",
                **({"sha": None} if text is None else {"content": text}),
            }
            for path, text in sorted(self.files.items())
        ]


def plan(root, submission):
    recipes = collection(root)
    new = deepcopy(validate(submission["recipe"]))
    slug = new["id"]
    old = recipes.get(slug)
    if submission["operation"] == "create":
        if old:
            raise Rejected("exists")
    else:
        if not old:
            raise Rejected("missing")
        if submission.get("base_revision") != revision(old):
            raise Rejected("stale")

    files = {}
    path = recipe_path(new).as_posix()
    if old and path != recipe_path(old).as_posix():
        files[recipe_path(old).as_posix()] = None
    previous_ref = (old or {}).get("source", {}).get("original_ref")
    if new.get("source", {}).get("original_ref") != previous_ref:
        raise Rejected("source")
    if original := submission.get("original_text"):
        ref = "sources/" + slug + ".txt"
        if (
            submission.get("approve_original") is not True
            or (root / ref).exists()
            or (root / ref).is_symlink()
            or (root / "sources").is_symlink()
        ):
            raise Rejected("source")
        new.setdefault("source", {})["original_ref"] = ref
        files[ref] = bounded(original)
    if new == old:
        raise Rejected("same")
    text = yaml.safe_dump(new, allow_unicode=True, sort_keys=False, width=1000)
    if validate(load_text(text)) != new:
        raise Invalid("YAML round-trip failed.")
    files[path] = text
    return Change(slug, "update" if old else "add", files)


def preview(root, change):
    """Build a throwaway checkout with the proposed files. Keep trusted main unchanged."""
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        for name in ("recipes", "images", "sources"):
            folder = root / name
            if folder.is_symlink():
                raise Invalid("Unsafe content folder.")
            if folder.exists():
                shutil.copytree(folder, work / name, symlinks=True)
        for relative, text in change.files.items():
            path = work / relative
            if not path.resolve().is_relative_to(work.resolve()) or path.is_symlink():
                raise Invalid("Unsafe submission path.")
            if text is None:
                path.unlink()
            else:
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_text(text, encoding="utf-8")
        output = build(work, CONFIG["site_url"])
        check_site(output, CONFIG["site_url"])
