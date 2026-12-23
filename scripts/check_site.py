"""Inspect the actual artifact, including non-JavaScript pages and JSON-LD."""

import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

from bs4 import BeautifulSoup

from publisher.build import CONFIG, checked_site_url
from publisher.data import ROOT, revision, validate


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def check_site(directory: Path, site_url: str):
    base = checked_site_url(site_url)
    assert (directory / "index.html").is_file()
    ocr = directory / "assets/ocr"
    expected = {"entry.js"} | {
        "7.0.0/" + name
        for name in (
            "worker.min.js",
            "worker.min.js.LICENSE.txt",
            "eng.traineddata.gz",
            "tesseract-LICENSE.txt",
            "core-LICENSE.txt",
            "tessdata-fast-LICENSE.txt",
            "tesseract-core-lstm.wasm.js",
            "tesseract-core-simd-lstm.wasm.js",
            "tesseract-core-relaxedsimd-lstm.wasm.js",
        )
    }
    assert {p.relative_to(ocr).as_posix() for p in ocr.rglob("*") if p.is_file()} == expected
    recipes = read_json(directory / "recipe-index.json")
    ids = {recipe["id"] for recipe in recipes}
    assert len(ids) == len(recipes)
    assert [r["id"] for r in recipes] == [
        r["id"] for r in read_json(directory / "search-index.json")
    ]
    for path in directory.rglob("*"):
        assert not path.is_symlink()
        if path.is_file():
            assert path.suffix in {
                ".json",
                ".html",
                ".js",
                ".css",
                ".webp",
                ".svg",
                ".png",
                ".jpg",
                ".jpeg",
                ".woff2",
                ".txt",
                ".gz",
            }, path
            if path.suffix == ".gz":
                assert path == ocr / "7.0.0/eng.traineddata.gz"
            if path.suffix == ".txt":
                assert path.name in {
                    "dm-sans-license.txt",
                    "fraunces-license.txt",
                    "tesseract-LICENSE.txt",
                    "core-LICENSE.txt",
                    "tessdata-fast-LICENSE.txt",
                    "worker.min.js.LICENSE.txt",
                }
    for path in directory.rglob("index.html"):
        soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
        route = path.relative_to(directory).as_posix().removesuffix("index.html")
        assert soup.select_one("link[rel=canonical]")["href"] == site_url + route
        assert len(soup.select("main h1")) == 1, path
        for element in soup.select("[href], [src]"):
            value = element.get("href", element.get("src"))
            url = urlsplit(value)
            if url.scheme:
                assert url.scheme in {"https", "http"}
                continue
            if value.startswith("#"):
                assert soup.find(id=url.fragment), value
                continue
            assert url.path.startswith(base) and not url.netloc, (value, path)
            target = directory / url.path.removeprefix(base)
            if url.path.endswith("/"):
                target = target / "index.html"
            assert target.is_file() and target.resolve().is_relative_to(directory.resolve()), target
        scripts = soup.select('script[type="application/ld+json"]')
        if not re.fullmatch("recipes/[^/]+/", route):
            assert not scripts
            continue
        assert path.parent.name in ids
        assert len(scripts) == 1 and "<" not in scripts[0].string
        data = json.loads(scripts[0].string)
        assert data["@context"] == "https://schema.org" and data["@type"] == "Recipe"
        assert data["name"] == soup.h1.get_text()
        assert data["url"] == site_url + route
        assert data["recipeIngredient"] == [x.get_text() for x in soup.select(".ingredients li")]
        steps = soup.select(".steps li")
        assert data["recipeInstructions"] == [
            {
                "@type": "HowToStep",
                "text": x.select_one(".step-text").get_text(),
                "url": data["url"] + "#" + x["id"],
            }
            for x in steps
        ]
        for key in ("prepTime", "cookTime", "totalTime"):
            if key in data:
                assert re.fullmatch("PT[1-9][0-9]*M", data[key])
        if "image" in data:
            assert data["image"].startswith(site_url + "images/")
            assert (directory / data["image"].removeprefix(site_url)).is_file()
    for record in recipes:
        path = directory / "recipes" / record["id"]
        assert (path / "index.html").is_file()
        state = read_json(path / "recipe.json")
        assert state["recipe"]["status"] == "published"
        assert revision(validate(state["recipe"])) == state["revision"] == record["revision"]
    print(f"Verified links, edit data and Recipe JSON-LD for {len(ids)} published recipe(s).")


if __name__ == "__main__":
    check_site(ROOT / "dist", os.environ.get("SITE_URL") or CONFIG["site_url"])
