"""Small GitHub REST client for Actions. Only the installed gh reads GH_TOKEN."""

import json
import subprocess

REPOSITORY = "rmcleod8/doughpamine"


class APIError(RuntimeError):
    pass


def request(endpoint, data=None, *, pages=False):
    command = ["gh", "api", "--hostname", "github.com", "repos/" + REPOSITORY + "/" + endpoint]
    if pages:
        command.extend(["--paginate", "--slurp"])
    if data is not None:
        command.extend(["--method", "POST", "--input", "-"])
    result = subprocess.run(
        command,
        check=False,
        capture_output=True,
        timeout=90,
        text=True,
        input=json.dumps(data) if data is not None else None,
    )
    if result.returncode:
        # Do not echo API bodies, user input, headers or credentials.
        raise APIError(
            "GitHub rejected the request. Check repository permissions and branch state."
        )
    response = json.loads(result.stdout)
    return [row for page in response for row in page] if pages else response


def git_value(name):
    return subprocess.run(
        ["git", "rev-parse", name], capture_output=True, text=True, check=True
    ).stdout.strip()
