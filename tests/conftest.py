import json
from pathlib import Path

import pytest
import yaml

from publisher.data import recipe_path

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def recipe():
    return json.loads((FIXTURES / "sprinkle-cookies.json").read_text())


@pytest.fixture
def write_recipe(tmp_path):
    def store(recipe):
        path = tmp_path / recipe_path(recipe)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(yaml.safe_dump(recipe, allow_unicode=True, sort_keys=False))
        return path

    return store
