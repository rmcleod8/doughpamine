"""Bounded, text-only input for recipe files and issue submissions."""

import hashlib
import json
import math
import re
from pathlib import Path
from typing import ClassVar
from urllib.parse import urlsplit

import yaml
from jsonschema import Draft7Validator
from PIL import Image, UnidentifiedImageError

ROOT = Path(__file__).resolve().parents[1]
MAX_BYTES = 128 * 1024
MAX_DEPTH = 24
SCHEMA = json.loads((ROOT / "schemas/recipe.v1.schema.json").read_text())
Draft7Validator.check_schema(SCHEMA)
VALIDATOR = Draft7Validator(SCHEMA)
CATEGORIES = SCHEMA["properties"]["category"]["enum"]


class Invalid(ValueError):
    """An expected validation failure with a safe message for the submitter."""


class StrictLoader(yaml.SafeLoader):
    # Use YAML 1.2-style booleans, avoid implicit dates, octal and sexagesimal.
    yaml_implicit_resolvers: ClassVar[dict] = {}
    depth = nodes = 0

    def compose_node(self, parent, index):
        event = self.peek_event()
        if getattr(event, "anchor", None) or getattr(event, "tag", None):
            raise Invalid("YAML tags, anchors and aliases are not allowed.")
        self.depth += 1
        self.nodes += 1
        if self.depth > MAX_DEPTH or self.nodes > 12000:
            raise Invalid("YAML exceeds the structure limit.")
        node = super().compose_node(parent, index)
        self.depth -= 1
        return node

    def construct_mapping(self, node, deep=False):
        result = {}
        for key_node, value_node in node.value:
            key = self.construct_object(key_node, deep=deep)
            add_pair(result, key, self.construct_object(value_node, deep=deep))
        return result


for kind, pattern in {
    "null": r"^(?:~|null|Null|NULL|)$",
    "bool": r"^(?:true|True|TRUE|false|False|FALSE)$",
    "int": r"^[-+]?(?:0|[1-9][0-9]*)$",
    "float": r"^[-+]?(?:(?:[0-9]+\.[0-9]*|\.[0-9]+)(?:[eE][-+]?[0-9]+)?|[0-9]+[eE][-+]?[0-9]+)$",
}.items():
    StrictLoader.add_implicit_resolver("tag:yaml.org,2002:" + kind, re.compile(pattern), None)


def add_pair(result, key, value):
    if not isinstance(key, str) or key in {"<<", "__proto__", "constructor", "prototype"}:
        raise Invalid("Only ordinary text keys are allowed.")
    if key in result:
        raise Invalid("Duplicate key.")
    result[key] = value


def pairs(values):
    result = {}
    for key, value in values:
        add_pair(result, key, value)
    return result


def check_tree(value, depth=0):
    if depth > MAX_DEPTH:
        raise Invalid("Input exceeds the nesting limit.")
    if isinstance(value, dict):
        for key, item in value.items():
            check_tree(key, depth + 1)
            check_tree(item, depth + 1)
    elif isinstance(value, list):
        for item in value:
            check_tree(item, depth + 1)
    elif isinstance(value, str):
        if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]", value):
            raise Invalid("Invalid control character or Unicode.")
    elif isinstance(value, (float, int)) and (abs(value) > 2**53 - 1 or not math.isfinite(value)):
        raise Invalid("Unsafe number.")


def bounded(text, limit=MAX_BYTES):
    if len(text.encode("utf-8", errors="replace")) > limit:
        raise Invalid(f"Input exceeds {limit} bytes.")
    return text


def load_text(text, *, as_json=False):
    bounded(text)
    try:
        data = (
            json.loads(text, object_pairs_hook=pairs)
            if as_json
            else yaml.load(text, Loader=StrictLoader)
        )
        check_tree(data)
        return data
    except Invalid:
        raise
    except (yaml.YAMLError, ValueError, RecursionError, OverflowError) as exc:
        raise Invalid("Malformed JSON or YAML.") from exc


def read_text(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_BYTES:
        raise Invalid(f"Missing, unsafe or oversized file at {path.name}.")
    try:
        return bounded(path.read_text(encoding="utf-8"))
    except UnicodeError as exc:
        raise Invalid("Expected UTF-8 text.") from exc


def recipe_path(recipe):
    # Call only with a validated recipe. Do not use a display name for a path.
    return Path("recipes", recipe["category"], recipe["id"] + ".yaml")


def validate(recipe):
    check_tree(recipe)
    bounded(json.dumps(recipe, ensure_ascii=False, separators=(",", ":")))
    error = next(VALIDATOR.iter_errors(recipe), None)
    if error:
        field = ".".join(map(str, error.absolute_path)) or "recipe"
        raise Invalid(f"Check {field} ({error.validator}).")
    for field in (recipe["id"], recipe.get("image"), recipe.get("source", {}).get("original_ref")):
        if field and field != field.strip():
            raise Invalid("Unsafe path.")
    tags = recipe.get("tags", [])
    if any(tag != " ".join(tag.lower().split()) for tag in tags):
        raise Invalid("Use lowercase tags with single spaces.")
    ingredients = [item for group in recipe.get("ingredients", []) for item in group["items"]]
    for item in [*ingredients, recipe.get("yield", {})]:
        q = item.get("quantity")
        if isinstance(q, dict) and q["min"] > q["max"]:
            raise Invalid("The minimum quantity exceeds the maximum.")
    source = recipe.get("source", {})
    if source.get("url"):
        try:
            url = urlsplit(source["url"])
            if not url.hostname or url.port == 0 or source["url"].strip() != source["url"]:
                raise Invalid("Check the source URL.")
        except ValueError as exc:
            raise Invalid("Check the source URL.") from exc
    if "original_ref" in source and source["original_ref"] != f"sources/{recipe['id']}.txt":
        raise Invalid("The source text must use the recipe ID.")
    return recipe


def revision(recipe):
    """A digest of validated values independent of YAML whitespace and key order."""
    canonical = json.dumps(recipe, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def verify_image(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 10 * 1024 * 1024:
        raise Invalid("Missing, unsafe or oversized image.")
    try:
        with Image.open(path, formats=["JPEG", "PNG", "WEBP"]) as image:
            if (
                image.width * image.height > 25_000_000
                or path.suffix
                not in {"JPEG": [".jpg", ".jpeg"], "PNG": [".png"], "WEBP": [".webp"]}[image.format]
                or getattr(image, "is_animated", False)
            ):
                raise Invalid("Unsupported image format or dimensions.")
            image.verify()
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError, SyntaxError) as exc:
        raise Invalid("Invalid recipe image.") from exc


def collection(root=ROOT):
    """Load drafts too so duplicate IDs and invalid files cannot be hidden."""
    directory = root / "recipes"
    if directory.is_symlink() or not directory.is_dir():
        raise Invalid("Missing or unsafe recipes directory.")
    recipes = {}
    for category in sorted(directory.iterdir()):
        if category.is_symlink() or not category.is_dir() or category.name not in CATEGORIES:
            raise Invalid(f"Invalid category directory {category.name}.")
        for path in sorted(category.iterdir()):
            try:
                recipe = validate(load_text(read_text(path)))
                if root / recipe_path(recipe) != path:
                    raise Invalid("Path must match recipe category and ID.")
                if recipe["id"] in recipes:
                    raise Invalid("Duplicate recipe ID.")
                if recipe.get("image"):
                    if (root / "images").is_symlink():
                        raise Invalid("Unsafe images directory.")
                    verify_image(root / recipe["image"])
                if ref := recipe.get("source", {}).get("original_ref"):
                    if (root / "sources").is_symlink():
                        raise Invalid("Unsafe sources directory.")
                    read_text(root / ref)
                recipes[recipe["id"]] = recipe
            except Invalid as exc:
                raise Invalid(f"{path.relative_to(root)} — {exc}") from exc
    return recipes


if __name__ == "__main__":
    recipes = collection()
    print(f"Validated {len(recipes)} recipes including drafts.")
