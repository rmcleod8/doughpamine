"""Build a portable, allowlisted site from the published portion of the cookbook."""

import argparse
import hashlib
import json
import os
import re
import shutil
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape
from PIL import Image, ImageOps

from publisher.data import CATEGORIES, ROOT, Invalid, collection, load_text, read_text, revision

PUBLIC = ROOT / "publisher"
ASSETS = PUBLIC / "static"
CONFIG = load_text(read_text(ROOT / "config.yaml"))


def checked_site_url(url):
    parsed = urlsplit(url)
    if (
        not re.fullmatch(r"https://[A-Za-z0-9.-]+/(?:[a-zA-Z0-9_-]+/)*", url)
        or not parsed.hostname
        or ".." in parsed.hostname
    ):
        raise Invalid("Use an absolute HTTPS site URL ending in a slash.")
    return parsed.path


def tag_slug(tag):
    if re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", tag):
        return tag
    ascii_tag = unicodedata.normalize("NFKD", tag).encode("ascii", "ignore").decode()
    slug = re.sub("[^a-z0-9]+", "-", ascii_tag).strip("-") or "tag"
    # A double hyphen reserves this namespace for non-slug tags.
    return slug + "--" + hashlib.sha256(tag.encode()).hexdigest()[:12]


def minutes(value):
    hours, rest = divmod(value, 60)
    return " ".join(x for x in [f"{hours} hr" if hours else "", f"{rest} min" if rest else ""] if x)


def display_yield(item):
    if not item:
        return None
    quantity = item.get("display_quantity") or item.get("quantity")
    if quantity is None:
        return None
    if isinstance(quantity, dict):
        quantity = f"{quantity['min']}–{quantity['max']}"
    return f"{quantity} {item.get('unit') or ''}".strip()


def ingredient_line(item):
    line = item["original"]
    details = []
    if item.get("optional") and "optional" not in line.lower():
        details.append("optional")
    if (qualifier := item.get("qualifier")) and qualifier.lower() not in line.lower():
        details.append(qualifier)
    if item.get("substitutions"):
        details.append("or " + " or ".join(item["substitutions"]))
    return line + (" (" + ", ".join(details) + ")" if details else "")


def metadata(recipe, site_url):
    canonical = site_url + f"recipes/{recipe['id']}/"
    data = {
        "@context": "https://schema.org",
        "@type": "Recipe",
        "name": recipe["name"],
        "url": canonical,
        "recipeCategory": recipe["category"].title(),
        "recipeIngredient": [
            ingredient_line(item) for group in recipe["ingredients"] for item in group["items"]
        ],
        "recipeInstructions": [
            {"@type": "HowToStep", "text": step["text"], "url": canonical + f"#step-{index}"}
            for index, step in enumerate(recipe["instructions"], 1)
        ],
    }
    if recipe.get("description"):
        data["description"] = recipe["description"]
    if recipe.get("image"):
        data["image"] = site_url + recipe["image"]
    if recipe.get("tags"):
        data["keywords"] = ", ".join(recipe["tags"])
    if value := display_yield(recipe.get("yield")):
        data["recipeYield"] = value
    for phase in ("prep", "cook", "total"):
        if value := recipe.get("timing", {}).get(phase + "_minutes"):
            data[phase + "Time"] = f"PT{value}M"
    if author := recipe.get("source", {}).get("author"):
        data["author"] = {"@type": "Person", "name": author}
    return data


def json_file(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")


def copy_assets(output, recipes):
    assets = output / "assets"
    assets.mkdir()
    shutil.copyfile(ROOT / ".build/import.js", assets / "import.js")
    shutil.copytree(ROOT / ".build/ocr", assets / "ocr")
    for name in ("site.css", "site.js", "shopping-list.js", "mark.svg", "import.css"):
        shutil.copyfile(ASSETS / name, assets / name)
    for name in ("fraunces", "dm-sans"):
        source = ROOT / "node_modules/@fontsource-variable" / name
        shutil.copyfile(source / "LICENSE", assets / (name + "-license.txt"))
        for style in ["normal", "italic"] if name == "fraunces" else ["normal"]:
            shutil.copyfile(
                source / "files" / f"{name}-latin-wght-{style}.woff2",
                assets / f"{name}-{style}.woff2",
            )
    for recipe in recipes:
        artwork = CONFIG["illustrations"].get(recipe["id"])
        if artwork and not recipe.get("image"):
            if not re.fullmatch("[a-z0-9-]+[.]jpg", artwork):
                raise Invalid("Invalid illustration name.")
            with Image.open(ASSETS / artwork) as art:
                art.save(assets / (recipe["id"] + ".webp"), quality=84)


def render(root, output, site_url):
    base = checked_site_url(site_url)
    recipes = sorted(
        (r for r in collection(root).values() if r["status"] == "published"),
        key=lambda r: (r["name"].casefold(), r["id"]),
    )
    copy_assets(output, recipes)
    submitters = CONFIG.get("submitter_ids", [])
    if not isinstance(submitters, list) or any(
        type(identity) is not int or identity <= 0 for identity in submitters
    ):
        raise Invalid("Invalid recipe submitter allowlist.")
    json_file(output / "data/submission-allowlist.json", {"ids": sorted(set(submitters))})
    api_origin = CONFIG.get("submission_api_origin", "")
    if api_origin not in ("", "https://api.doughpamine.kitchen"):
        raise Invalid("Invalid submission API origin.")
    counts = Counter(r["category"] for r in recipes)
    env = Environment(
        loader=FileSystemLoader(PUBLIC / "templates"),
        autoescape=select_autoescape(["html"]),
        undefined=StrictUndefined,
    )
    env.globals.update(
        site=CONFIG["site_name"],
        base=base,
        repository=CONFIG["repository"],
        submission_api_origin=api_origin,
        categories=CATEGORIES,
        counts=counts,
        ingredient_line=ingredient_line,
        tag_slug=tag_slug,
        display_yield=display_yield,
        minutes=minutes,
        illustrations=CONFIG["illustrations"],
        total=len(recipes),
    )

    def page(route, template, **context):
        path = output / route / "index.html"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            env.get_template(template + ".html").render(
                route=route, canonical=site_url + route, **context
            ),
            encoding="utf-8",
        )

    page("", "index", title="Family cookbook", recipes=recipes)
    page("recipes/", "index", title="All recipes", recipes=recipes)
    for category in CATEGORIES:
        page(
            f"categories/{category}/",
            "index",
            title=category.title(),
            recipes=[r for r in recipes if r["category"] == category],
        )
    for tag in sorted({tag for r in recipes for tag in r.get("tags", [])}):
        page(
            f"tags/{tag_slug(tag)}/",
            "index",
            title=tag,
            recipes=[r for r in recipes if tag in r.get("tags", [])],
        )
    page("import/", "import", title="Add a recipe")
    page("shopping-list/", "shopping-list", title="Shopping list")
    index = []
    search = []
    for r in recipes:
        route = f"recipes/{r['id']}/"
        page(route, "recipe", title=r["name"], r=r, data=metadata(r, site_url))
        if r.get("image"):
            target = output / r["image"]
            target.parent.mkdir(exist_ok=True)
            # Re-encode pixels without source file metadata, including location.
            with Image.open(root / r["image"]) as image:
                oriented = ImageOps.exif_transpose(image)
                oriented.info.clear()
                oriented.save(target, quality=90)
        digest = revision(r)
        json_file(output / route / "recipe.json", {"recipe": r, "revision": digest})
        index.append(
            {
                "id": r["id"],
                "name": r["name"],
                "category": r["category"],
                "url": base + route,
                "revision": digest,
                "json": base + route + "recipe.json",
            }
        )
        search.append(
            {
                **index[-1],
                "tags": r.get("tags", []),
                "description": r.get("description", ""),
                "ingredients": [
                    item["name"] for group in r["ingredients"] for item in group["items"]
                ],
            }
        )
    json_file(output / "search-index.json", search)
    json_file(output / "recipe-index.json", index)
    return len(recipes)


def build(root=ROOT, site_url=None):
    site_url = site_url or os.environ.get("SITE_URL") or CONFIG["site_url"]
    destination = root / "dist"
    if destination.is_symlink():
        raise Invalid("Refusing to replace a symbolic link.")
    with tempfile.TemporaryDirectory(dir=root) as scratch:
        stage = Path(scratch) / "site"
        stage.mkdir()
        count = render(root, stage, site_url)
        if destination.exists():
            destination.rename(Path(scratch) / "previous")
        stage.rename(destination)
    print(f"Built {count} published recipe(s) for {site_url}.")
    return destination


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site-url", help="Canonical HTTPS URL with trailing slash")
    build(site_url=parser.parse_args().site_url)
