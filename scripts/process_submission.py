"""Issue-to-PR workflow. All stages run trusted main and repeat authorization."""

import argparse
import hashlib
import json
import os
import re
import sys
from dataclasses import dataclass
from pathlib import Path

from publisher.build import CONFIG
from publisher.data import ROOT, Invalid
from scripts.github_api import REPOSITORY, APIError, git_value, request
from scripts.submission import MESSAGES, Rejected, parse_payload, plan, preview


@dataclass(frozen=True)
class Issue:
    number: int
    author: int
    body: str

    @property
    def fingerprint(self):
        return hashlib.sha256(f"{self.number}:{self.author}:{self.body}".encode()).hexdigest()


def listed(identity, ids):
    return (
        type(identity) is int
        and identity > 0
        and isinstance(ids, list)
        and any(type(value) is int and identity == value for value in ids)
    )


def authorize(event, event_name, config, api):
    """Read GitHub identities before interpreting any user-supplied payload."""
    if event.get("repository", {}).get("full_name") != REPOSITORY:
        return None
    authors = config.get("submitter_ids", [])
    actor = event.get("sender", {}).get("id")
    if event_name == "issues" and event.get("action") == "opened":
        snapshot = event.get("issue", {})
        if not listed(actor, authors) or actor != snapshot.get("user", {}).get("id"):
            return None
        number = snapshot.get("number")
    elif event_name == "workflow_dispatch":
        if not listed(actor, config.get("maintainer_ids", [])):
            return None
        raw = event.get("inputs", {}).get("issue")
        if not isinstance(raw, str) or not re.fullmatch("[1-9][0-9]{0,9}", raw):
            return None
        number = int(raw)
    else:
        return None
    if type(number) is not int or not 0 < number <= 9999999999:
        return None
    live = api(f"issues/{number}")
    author = live.get("user", {}).get("id")
    if (
        live.get("number") != number
        or "pull_request" in live
        or live.get("state") != "open"
        or not listed(author, authors)
    ):
        return None
    body = live.get("body") or ""
    if event_name == "issues" and (author != actor or body != snapshot.get("body")):
        return None
    return Issue(number, author, body)


def check_main(api, base):
    if api("git/ref/heads/main")["object"]["sha"] != base:
        raise Rejected("moved")


def check_pulls(api, branch, slug, marker):
    """Stop for a competing PR even when the other author used a manual branch."""
    prior = api(f"pulls?state=all&head=rmcleod8:{branch}&per_page=100", pages=True)
    for pr in prior:
        if (
            pr["head"]["ref"] == branch
            and pr["base"]["ref"] == "main"
            and (pr["head"].get("repo") or {}).get("full_name") == REPOSITORY
            and marker in (pr.get("body") or "")
        ):
            return pr["number"]
        raise Rejected("conflict")
    for pr in api("pulls?state=open&base=main&per_page=100", pages=True):
        files = api(f"pulls/{pr['number']}/files?per_page=100", pages=True)
        if len(files) >= 3000 or any(
            path.startswith("recipes/") and path.endswith("/" + slug + ".yaml")
            for change in files
            for path in (change["filename"], change.get("previous_filename", ""))
        ):
            raise Rejected("conflict")
    return None


def create_pr(api, issue, change, base, base_tree, still_authorized):
    """Create one non-forced branch. Recover an identical interrupted run without moving refs."""
    branch = f"recipe/{issue.number}-{change.slug}"
    marker = f"<!-- doughpamine:issue:{issue.number}:{issue.fingerprint} -->"
    message = f"recipe: {change.verb} {change.slug}"
    check_main(api, base)
    previous = check_pulls(api, branch, change.slug, marker)
    if previous:
        return previous
    refs = api(f"git/matching-refs/heads/recipe/{issue.number}-")
    if any(ref["ref"] != "refs/heads/" + branch for ref in refs):
        raise Rejected("conflict")
    tree = api("git/trees", {"base_tree": base_tree, "tree": change.tree()})["sha"]
    if refs:
        head = refs[0]["object"]["sha"]
        commit = api("git/commits/" + head)
        if (
            commit["tree"]["sha"] != tree
            or commit["message"] != message
            or [parent["sha"] for parent in commit["parents"]] != [base]
        ):
            raise Rejected("conflict")
    else:
        head = api("git/commits", {"message": message, "tree": tree, "parents": [base]})["sha"]
        if not still_authorized():
            raise Rejected("moved")
        check_main(api, base)
        # POSTing a new ref fails atomically if another run already owns the name.
        api("git/refs", {"ref": "refs/heads/" + branch, "sha": head})
    if not still_authorized() or api("git/ref/heads/" + branch)["object"]["sha"] != head:
        raise Rejected("moved")
    check_main(api, base)
    pr = api(
        "pulls",
        {
            "title": message,
            "head": branch,
            "base": "main",
            "body": f"{marker}\n\nCloses #{issue.number}\n\n"
            "Review quantities, original wording, source permission and changed paths. "
            "Approve the validation workflows if prompted. Check the private preview against current main before merging.",
        },
    )
    return pr["number"]


def comment(api, issue, result, pr):
    if pr and re.fullmatch(r"[1-9]\d{0,9}", pr):
        body = f"Recipe pull request [#{pr}](https://github.com/{REPOSITORY}/pull/{pr}) is ready for human review."
    else:
        body = MESSAGES.get(result, MESSAGES["failed"])
    path = f"issues/{issue.number}/comments"
    existing = api(path + "?per_page=100", pages=True)
    if not any(
        row["user"]["login"] == "github-actions[bot]" and row.get("body") == body
        for row in existing
    ):
        api(path, {"body": body})


def output(**items):
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as handle:
        for name, value in items.items():
            if not re.fullmatch(r"[a-z0-9_-]{1,80}", str(value)):
                raise Invalid("Invalid job output.")
            print(f"{name}={value}", file=handle)


def run(stage):
    if (
        os.environ.get("GITHUB_REF") != "refs/heads/main"
        or os.environ.get("GITHUB_REPOSITORY") != REPOSITORY
        or CONFIG.get("repository") != REPOSITORY
    ):
        return
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))

    def current():
        return authorize(event, os.environ["GITHUB_EVENT_NAME"], CONFIG, request)

    issue = current()
    if not issue or (stage != "check" and os.environ.get("FINGERPRINT") != issue.fingerprint):
        print("Skipped. The issue is closed, changed or unauthorized.")
        return
    if stage == "report":
        comment(request, issue, os.environ.get("RESULT"), os.environ.get("PR"))
        return
    if stage == "check":
        output(allowed="true", fingerprint=issue.fingerprint)
    try:
        submission = parse_payload(issue.body)
        change = plan(ROOT, submission)
        preview(ROOT, change)
        if stage == "check":
            output(ready="true", slug=change.slug)
            return
        if os.environ.get("EXPECTED_SLUG") != change.slug:
            raise Rejected("moved")
        number = create_pr(
            request,
            issue,
            change,
            git_value("HEAD"),
            git_value("HEAD^{tree}"),
            lambda: current() == issue,
        )
        output(pr=number)
    except Rejected as exc:
        output(result=exc.code)
    except Invalid:
        output(result="invalid")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=["check", "publish", "report"])
    try:
        run(parser.parse_args().stage)
    except (APIError, OSError, ValueError, KeyError):
        print(
            "Submission stopped. Verify the issue, application permissions and branch state.",
            file=sys.stderr,
        )
        sys.exit(1)
