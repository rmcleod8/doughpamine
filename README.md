# Doughpamine

A family cookbook built from versioned recipe files. Recipes are readable without JavaScript. Each recipe includes server-rendered Schema.org Recipe data for cooking mode on Apple HomeView.

## Local preview

Use [uv](https://docs.astral.sh/uv/) with Python 3.12 and Node 24 with npm. The Python version is selected by `.python-version`.

```sh
make setup
make test
make build
make serve
```

Open the loopback link printed by the server. The default build uses the GitHub project path. Run `SITE_URL=https://example.org/ make build` to check a root mount. Files in `dist/` are generated. The app has no live deployment by default.

See [the plan](IMPLEMENTATION.md) and [verification log](PROGRESS.md) for release gates.
