import json
from copy import deepcopy

import pytest

from publisher.data import Invalid, collection, load_text, revision
from scripts import process_submission as workflow
from scripts.github_api import REPOSITORY
from scripts.submission import CLOSE, FENCE, OPEN, Rejected, parse_payload, plan, preview


def block(data):
    return "\n".join(
        ["Ignored headings", OPEN, FENCE + "json", json.dumps(data), FENCE, CLOSE, "Footer"]
    )


def create(recipe, **extra):
    return {"version": 1, "operation": "create", "recipe": recipe, **extra}


def event(body):
    return {
        "repository": {"full_name": REPOSITORY},
        "action": "opened",
        "sender": {"id": 12},
        "issue": {"number": 32, "user": {"id": 12}, "state": "open", "body": body},
    }


def rejects(code, fn, *args):
    with pytest.raises(Rejected) as caught:
        fn(*args)
    assert caught.value.code == code


def test_authorize_checks_sender_original_author_and_live_issue():
    opened = event("bad body")
    config = {"submitter_ids": [12], "maintainer_ids": [19]}

    def forbidden(*args):
        pytest.fail("No API requests expected.")

    def live(path):
        assert path == "issues/32"
        return opened["issue"]

    for ids in [[], None, [13], ["12"], [True]]:
        assert workflow.authorize(opened, "issues", {"submitter_ids": ids}, forbidden) is None
    assert workflow.authorize(opened, "issues", config, live) == workflow.Issue(32, 12, "bad body")
    assert (
        workflow.authorize(
            opened, "issues", config, lambda _: {**opened["issue"], "body": "changed"}
        )
        is None
    )
    for patch in [{"state": "closed"}, {"pull_request": {}}, {"user": {"id": 13}}, {"number": 22}]:
        assert (
            workflow.authorize(
                opened, "issues", config, lambda _, patch=patch: {**opened["issue"], **patch}
            )
            is None
        )
    retry = {**opened, "inputs": {"issue": "32"}}
    assert workflow.authorize(retry, "workflow_dispatch", config, forbidden) is None
    retry["sender"] = {"id": 19}
    assert workflow.authorize(retry, "workflow_dispatch", config, live).author == 12
    assert (
        workflow.authorize(
            retry, "workflow_dispatch", config, lambda _: {**opened["issue"], "user": {"id": 22}}
        )
        is None
    )
    retry["inputs"]["issue"] = "32 & echo x"
    assert workflow.authorize(retry, "workflow_dispatch", config, forbidden) is None


def test_payload_rejects_ambiguous_input(recipe):
    data = create(recipe)
    body = block(data)
    assert parse_payload(body.replace("\n", "\r\n")) == data
    for invalid in [
        "",
        body + body,
        body.replace(CLOSE, ""),
        body.replace(FENCE, ""),
        body.replace('"version": 1', '"version": 1, "version": 2'),
        "x" * 60001 + body,
        block({**data, "operation": "remove"}),
        block({**data, "version": True}),
        block({**data, "sender": 12}),
        block({**data, "operation": "update"}),
        block({**data, "recipe": {"id": "../escape"}}),
    ]:
        with pytest.raises(Invalid):
            parse_payload(invalid)
    rejects("source", parse_payload, block({**data, "original_text": "private"}))


def test_new_submission_is_inert_and_only_approved_source_is_written(tmp_path, recipe):
    (tmp_path / "recipes").mkdir()
    recipe["notes"] = ["$(touch bad) ${{ github.token }} <script>bad</script>"]
    change = plan(tmp_path, parse_payload(block(create(recipe))))
    assert list(change.files) == ["recipes/desserts/sprinkle-cookies.yaml"]
    assert load_text(next(iter(change.files.values()))) == recipe
    original = "Preserve this line.\n  And this.\n"
    approved = create(recipe, original_text=original, approve_original=True)
    change = plan(tmp_path, parse_payload(block(approved)))
    assert change.files["sources/sprinkle-cookies.txt"] == original
    preview(tmp_path, change)
    assert list(tmp_path.iterdir()) == [tmp_path / "recipes"]
    (tmp_path / "sources").mkdir()
    (tmp_path / "sources/sprinkle-cookies.txt").write_text("existing")
    rejects("source", plan, tmp_path, approved)


def test_stale_update_and_deliberate_move(tmp_path, recipe, write_recipe):
    write_recipe(recipe)
    rejects("exists", plan, tmp_path, create(recipe))
    payload = {**create(recipe), "operation": "update", "base_revision": "0" * 64}
    rejects("stale", plan, tmp_path, payload)
    payload["base_revision"] = revision(recipe)
    rejects("same", plan, tmp_path, payload)
    payload["recipe"] = {**recipe, "category": "other"}
    change = plan(tmp_path, parse_payload(block(payload)))
    assert change.verb == "update"
    assert change.files["recipes/desserts/sprinkle-cookies.yaml"] is None
    assert change.tree()[0]["sha"] is None
    assert load_text(change.files["recipes/other/sprinkle-cookies.yaml"]) == payload["recipe"]
    preview(tmp_path, change)
    assert collection(tmp_path)[recipe["id"]] == recipe
    payload["recipe"]["id"] = "new-id"
    rejects("missing", plan, tmp_path, payload)


class GitHub:
    """A closed set of permitted API calls, never a network request."""

    def __init__(self, issue):
        self.issue = issue
        self.main = "mainsha"
        self.refs = []
        self.pull = None
        self.commit = None
        self.open_files = []
        self.writes = []
        self.comments = []

    def __call__(self, endpoint, data=None, *, pages=False):
        if data is not None:
            self.writes.append(endpoint)
        if endpoint == "issues/32":
            return self.issue
        if endpoint.startswith("issues/32/comments"):
            if data:
                self.comments.append({"user": {"login": "github-actions[bot]"}, **data})
            return self.comments
        if endpoint == "git/ref/heads/main":
            return {"object": {"sha": self.main}}
        if endpoint.startswith("pulls?state=all&"):
            return [self.pull] if self.pull else []
        if endpoint.startswith("pulls?state=open"):
            return [{"number": 1}] if self.open_files else []
        if endpoint == "pulls/1/files?per_page=100":
            return self.open_files
        if endpoint.startswith("git/matching-refs/"):
            return self.refs
        if endpoint == "git/trees":
            assert data["base_tree"] == "basetree"
            assert all(x["path"].startswith("recipes/") for x in data["tree"])
            return {"sha": "tree"}
        if endpoint == "git/commits":
            self.commit = {
                "tree": {"sha": data["tree"]},
                "message": data["message"],
                "parents": [{"sha": data["parents"][0]}],
            }
            return {"sha": "newhead"}
        if endpoint == "git/refs":
            assert not self.refs
            self.refs.append({"object": {"sha": data["sha"]}, "ref": data["ref"]})
            return {}
        if endpoint == "git/commits/newhead":
            return self.commit
        if endpoint == "git/ref/heads/recipe/32-sprinkle-cookies":
            return self.refs[0]
        if endpoint == "pulls":
            assert not self.pull
            assert data["base"] == "main" and data["head"] == "recipe/32-sprinkle-cookies"
            assert data["title"] == "recipe: add sprinkle-cookies" and "Closes #32" in data["body"]
            self.pull = {
                "number": 57,
                "head": {"ref": data["head"], "repo": {"full_name": REPOSITORY}},
                "base": {"ref": "main"},
                "body": data["body"],
            }
            return self.pull
        pytest.fail("Unexpected API or write: " + endpoint)


def test_retry_conflicts_and_interrupted_run(tmp_path, recipe):
    (tmp_path / "recipes").mkdir()
    change = plan(tmp_path, create(recipe))
    issue = workflow.Issue(32, 12, block(create(recipe)))
    api = GitHub(event(issue.body)["issue"])

    def submit(still=lambda: True):
        return workflow.create_pr(api, issue, change, "mainsha", "basetree", still)

    api.open_files = [{"filename": "recipes/bread/sprinkle-cookies.yaml"}]
    rejects("conflict", submit)
    assert not api.writes
    api.open_files = []
    api.main = "moved"
    rejects("moved", submit)
    api.main = "mainsha"
    checks = iter([True, False])
    rejects("moved", submit, lambda: next(checks))
    assert api.refs and api.pull is None
    api.commit["tree"]["sha"] = "unrelated"
    rejects("conflict", submit)
    api.commit["tree"]["sha"] = "tree"
    assert submit() == 57
    before = list(api.writes)
    assert submit() == 57 and before == api.writes
    assert api.writes.count("git/refs") == api.writes.count("pulls") == 1
    workflow.comment(api, issue, None, "57")
    workflow.comment(api, issue, None, "57")
    assert len(api.comments) == 1 and "/pull/57" in api.comments[0]["body"]


def test_three_workflow_stages(tmp_path, recipe, monkeypatch):
    (tmp_path / "recipes").mkdir()
    opened = event(block(create(recipe)))
    api = GitHub(deepcopy(opened["issue"]))
    event_file = tmp_path / "event.json"
    event_file.write_text(json.dumps(opened))
    outputs = tmp_path / "output"
    for key, value in {
        "GITHUB_REPOSITORY": REPOSITORY,
        "GITHUB_REF": "refs/heads/main",
        "GITHUB_EVENT_NAME": "issues",
        "GITHUB_EVENT_PATH": str(event_file),
        "GITHUB_OUTPUT": str(outputs),
    }.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setattr(workflow, "request", api)
    monkeypatch.setattr(workflow, "ROOT", tmp_path)
    monkeypatch.setattr(
        workflow, "git_value", lambda name: "mainsha" if name == "HEAD" else "basetree"
    )
    monkeypatch.setattr(workflow, "CONFIG", {"repository": REPOSITORY, "submitter_ids": []})
    workflow.run("check")
    assert not outputs.exists() and not api.writes
    workflow.CONFIG["submitter_ids"] = [12]
    workflow.run("check")
    values = dict(line.split("=") for line in outputs.read_text().splitlines())
    assert values["allowed"] == values["ready"] == "true" and not api.writes
    monkeypatch.setenv("EXPECTED_SLUG", values["slug"])
    monkeypatch.setenv("FINGERPRINT", values["fingerprint"])
    api.issue["body"] = "changed"
    workflow.run("publish")
    assert not api.writes
    api.issue["body"] = opened["issue"]["body"]
    workflow.run("publish")
    assert "pr=57" in outputs.read_text()
    monkeypatch.setenv("PR", "57")
    workflow.run("report")
    assert api.comments
