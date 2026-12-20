import json
from copy import deepcopy

import pytest
from bs4 import BeautifulSoup
from PIL import Image

from publisher.build import build, checked_site_url
import publisher.build as publisher_build
from publisher.data import Invalid, collection, load_text, validate
from scripts.check_site import check_site


@pytest.mark.parametrize("url", ["https://example.org/", "https://rmcleod8.github.io/doughpamine/"])
def test_first_recipe(tmp_path, recipe, write_recipe, url, monkeypatch):
    configured = deepcopy(publisher_build.CONFIG)
    configured["submitter_ids"] = [19917124]
    configured["submission_api_origin"] = ""
    monkeypatch.setattr(publisher_build, "CONFIG", configured)
    write_recipe(recipe)
    site = build(tmp_path, url)
    check_site(site, url)
    assert json.loads((site / "data/submission-allowlist.json").read_text()) == {
        "ids": [19917124]
    }
    assert 'data-api-origin=""' in (site / "import/index.html").read_text()
    doc = BeautifulSoup((site / "recipes/sprinkle-cookies/index.html").read_text(), "html.parser")
    data = json.loads(doc.select_one('script[type="application/ld+json"]').string)
    assert data["recipeIngredient"] == [
        "1.5 sticks of butter",
        ".75 cup sugar",
        "2 tsp vanilla",
        ".5 tsp almond extract",
        "1 egg",
        "2 cup flour",
        ".5 tsp baking powder",
        ".5 tsp salt",
        "sprinkles",
    ]
    assert len(data["recipeInstructions"]) == 8
    assert [step["text"] for step in data["recipeInstructions"]][-2:] == [
        "Refrigerate for 1 hour.",
        "Bake at 350°F for 9–11 minutes.",
    ]
    assert not {"cookTime", "prepTime", "totalTime", "recipeYield", "image"}.intersection(data)
    assert "1 hr" in doc.get_text()
    assert "Sprinkle Cookies" in (site / "index.html").read_text()


def test_submission_configuration_renders_enabled_api_and_all_ids(
    tmp_path, recipe, write_recipe, monkeypatch
):
    write_recipe(recipe)
    configured = deepcopy(publisher_build.CONFIG)
    configured["submitter_ids"] = [19917124, 42]
    configured["submission_api_origin"] = "https://api.doughpamine.kitchen"
    monkeypatch.setattr(publisher_build, "CONFIG", configured)
    site = build(tmp_path, "https://example.org/")
    assert json.loads((site / "data/submission-allowlist.json").read_text()) == {
        "ids": [42, 19917124]
    }
    assert 'data-api-origin="https://api.doughpamine.kitchen"' in (
        site / "import/index.html"
    ).read_text()


def test_private_files_and_drafts_excluded(tmp_path, recipe, write_recipe):
    path = write_recipe(recipe)
    build(tmp_path)
    write_recipe(
        {"schema_version": 1, "id": recipe["id"], "status": "draft", "category": "desserts"}
    )
    assert path.is_file()
    (tmp_path / "private.csv").write_text("secret")
    (tmp_path / "images").mkdir()
    (tmp_path / "images/private.jpg").write_text("secret")
    site = build(tmp_path, "https://example.org/")
    check_site(site, "https://example.org/")
    assert not (site / "recipes/sprinkle-cookies").exists()
    assert not (site / "assets/sprinkle-cookies.webp").exists()
    assert not (site / "images").exists()
    for path in site.rglob("*"):
        if path.suffix in (".html", ".json"):
            assert "sprinkle-cookies" not in path.read_text()
            assert "secret" not in path.read_text()


def test_safe_rendering(tmp_path, recipe, write_recipe):
    attack = '</script><script>alert("bad")</script><img onerror=alert(1)>'
    recipe["name"] = attack
    recipe["ingredients"][0]["items"][0]["original"] = attack
    recipe["instructions"][0]["text"] = attack
    recipe["notes"] = ["${{ secrets.X }} {{7*7}} $(touch unsafe)"]
    recipe["tags"] = ["piñata!", "piñata?", "食べ物"]
    write_recipe(recipe)
    site = build(tmp_path, "https://example.org/")
    check_site(site, "https://example.org/")
    html = (site / "recipes/sprinkle-cookies/index.html").read_text()
    assert "<script>alert" not in html and attack not in html
    assert "{{7*7}}" in html
    assert len(list((site / "tags").iterdir())) == 3


def test_known_metadata(tmp_path, recipe, write_recipe):
    recipe.update(
        {
            "yield": {"quantity": 2, "unit": "trays"},
            "timing": {"prep_minutes": 12, "cook_minutes": 20},
            "image": "images/recipe.jpg",
        }
    )
    (tmp_path / "images").mkdir()
    Image.new("RGB", (10, 10)).save(tmp_path / recipe["image"])
    write_recipe(recipe)
    site = build(tmp_path, "https://example.org/test/")
    check_site(site, "https://example.org/test/")
    html = (site / "recipes/sprinkle-cookies/index.html").read_text()
    data = json.loads(
        BeautifulSoup(html, "html.parser").select_one("[type='application/ld+json']").string
    )
    assert data["image"] == "https://example.org/test/images/recipe.jpg"
    assert data["prepTime"] == "PT12M" and data["cookTime"] == "PT20M"
    assert "totalTime" not in data
    assert data["recipeYield"] == "2 trays"


@pytest.mark.parametrize(
    "text",
    [
        "a: 1\na: 2",
        "!!str test",
        "[",
        "a: &x hello\nb: *x",
        "x: !!python/object:bad {}",
        "x: 1e400",
        "x" * 131073,
        "[" * 50 + "]" * 50,
        "1: two",
        "__proto__: 1",
    ],
)
def test_untrusted_yaml(text):
    with pytest.raises(Invalid):
        load_text(text)


@pytest.mark.parametrize(
    "changes",
    [
        {"id": "../bad"},
        {"id": "Bad-id"},
        {"id": "bad\n"},
        {"name": "   "},
        {"category": "unknown"},
        {"instructions": []},
        {"unexpected": True},
        {"ingredients": [{"group": "a", "items": []}]},
        {"source": {"url": "javascript:alert(1)"}},
        {"image": "images/../private.jpg"},
        {"timing": {"cook_minutes": 0}},
        {"tags": ["UPPER"]},
    ],
)
def test_invalid_fields(recipe, changes):
    with pytest.raises(Invalid):
        validate({**recipe, **changes})


@pytest.mark.parametrize(
    "amount", [0, -1, float("nan"), float("inf"), 10**20, {"min": 9, "max": 1}]
)
def test_invalid_amounts(recipe, amount):
    recipe["ingredients"][0]["items"][0]["quantity"] = amount
    with pytest.raises(Invalid):
        validate(recipe)


def test_repository_integrity(tmp_path, recipe, write_recipe):
    real = write_recipe(recipe)
    other = write_recipe({**recipe, "category": "other"})
    with pytest.raises(Invalid, match="Duplicate"):
        collection(tmp_path)
    other.unlink()
    wrong = real.with_name("renamed.yaml")
    real.rename(wrong)
    with pytest.raises(Invalid, match="Path"):
        collection(tmp_path)
    real.symlink_to(wrong)
    with pytest.raises(Invalid):
        collection(tmp_path)


def test_missing_images(tmp_path, recipe, write_recipe):
    write_recipe({**recipe, "image": "images/missing.jpg"})
    with pytest.raises(Invalid, match="image"):
        collection(tmp_path)


@pytest.mark.parametrize(
    "url",
    [
        "http://domain.org/",
        "//bad/",
        "https://good/../a",
        "https://a",
        "https://a/?x=",
        "https://a/path/#test",
    ],
)
def test_invalid_url(url):
    with pytest.raises(Invalid):
        checked_site_url(url)


def test_shared_validation_cases(recipe):
    from pathlib import Path

    for case in json.loads((Path(__file__).parent / "fixtures/validation.json").read_text()):
        candidate = {**recipe, **case["patch"]}
        if case["valid"]:
            assert validate(candidate) == candidate
        else:
            with pytest.raises(Invalid):
                validate(candidate)
