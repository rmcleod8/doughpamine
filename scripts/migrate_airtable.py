"""Dry-run the owner-curated Airtable ZIP in a new private staging directory."""

import argparse
import io
import json
import tempfile
import zipfile
from pathlib import Path

import yaml
from PIL import Image, ImageOps

from publisher.build import CONFIG, build
from publisher.data import ROOT, collection, load_text, recipe_path, validate
from scripts.check_site import check_site


def dry_run(archive):
    private = ROOT / "private"
    private.mkdir(exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix="migration-", dir=private))
    existing = collection()
    flags = []
    used = set()
    photos = set()
    with zipfile.ZipFile(archive) as bundle:
        manifest = json.loads(bundle.read("migration/import-manifest.json"))
        source = json.loads(bundle.read("migration/airtable-source.json"))
        records = {r["record_id"] for r in source}
        if (
            len(records) != len(source)
            or len(manifest) != len(source)
            or records != {r["record_id"] for r in manifest}
        ):
            raise ValueError("Source and manifest identities differ")
        for row in manifest:
            flags.extend(f"{row['airtable_name']} — {flag}" for flag in row["review_flags"])
            if row["status"] == "excluded":
                continue
            recipe = load_text(bundle.read(row["path"]).decode())
            gallery = recipe.pop("images")
            rating = recipe.pop("chef_rating")
            cover = recipe.pop("image")
            validate(recipe)
            path = recipe_path(recipe)
            slug = recipe["id"]
            if str(path) != row["path"] or slug in used:
                raise ValueError("Duplicate or mismatched path")
            used.add(slug)
            for photo in gallery:
                with Image.open(io.BytesIO(bundle.read(photo))) as image:
                    image.verify()
                photos.add(photo)
            if cover:
                if cover not in gallery:
                    raise ValueError("Missing cover")
                recipe["image"] = f"images/{slug}.jpg"
                target = stage / recipe["image"]
                target.parent.mkdir(exist_ok=True)
                with Image.open(io.BytesIO(bundle.read(cover))) as image:
                    clean = ImageOps.exif_transpose(image).convert("RGB")
                    clean.thumbnail((1600, 1600))
                    clean.save(target, quality=88)
            if rating is not None:
                recipe.setdefault("notes", []).append(f"Chef rating: {rating}/5")
            if slug in existing:
                if (
                    slug == "sprinkle-cookies"
                    and recipe["ingredients"][-1]["items"][-1].get("qualifier")
                    == "measure with your heart"
                ):
                    del recipe["ingredients"][-1]["items"][-1]["qualifier"]
                if slug != "sprinkle-cookies" or any(
                    recipe[k] != existing[slug][k]
                    for k in ("ingredients", "instructions", "timing")
                ):
                    raise ValueError("Existing recipe needs review")
                recipe = existing[slug]
            target = stage / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(yaml.safe_dump(recipe, allow_unicode=True, sort_keys=False))
        if photos != {
            name
            for name in bundle.namelist()
            if name.startswith("images/") and name.endswith(".jpg")
        }:
            raise ValueError("Unreconciled photos")
    check_site(build(stage), CONFIG["site_url"])
    report = f"{len(source)} source rows; {len(source) - len(used)} excluded; {len(used - existing.keys())} additions; {len(used & existing.keys())} existing; {len(used)} recipes in preview; {len(photos)} photos verified.\n"
    (stage / "REVIEW.txt").write_text(report + "\n" + "\n".join(flags))
    print(report, stage)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    dry_run(parser.parse_args().archive)
