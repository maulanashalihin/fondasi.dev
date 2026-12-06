---
title: "Installation"
description: "Pick your OS below. One command installs the fondasi CLI, the Go and Rust toolchains, and the scaffolders — then one more creates your app."
category: "getting-started"
publishedAt: "2026-12-06"
readingTime: "5 min read"
featured: true
---

Meet the fastest way to start a fondasi project: one `fondasi` command that installs every prerequisite, scaffolds Go or Rust apps, and hands daily development to your AI agent. No toolchain hunting, no plugin sprawl.

Pick your operating system — the steps after installing are identical.

## macOS & Linux — install.sh

Install the CLI with this command:

```sh
curl -fsSL https://fondasi.dev/install.sh | sh
```

By default the installer sets up **both** stacks. To install only one, pass a flag:

```sh
curl -fsSL https://fondasi.dev/install.sh | sh -s -- --go    # Go only
curl -fsSL https://fondasi.dev/install.sh | sh -s -- --rust  # Rust only
```

To preview what the installer would do without changing anything, add `--dry-run`.

What it does: downloads the prebuilt `fondasi` binary into `~/.local/bin`
(verified against `SHA256SUMS.txt`), tells you how to add that directory to
your `PATH`, then runs `fondasi setup` — installing the Go toolchain, Rust
via rustup, `just`, and `fondasi-new`, skipping anything you already have.
Prerequisites: `curl` + `git` (`tar` too, for Go).

## Windows — install.ps1

Run this command in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -c "irm https://fondasi.dev/install.ps1 | iex"
```

What it does: downloads the prebuilt `fondasi.exe` into
`%USERPROFILE%\.fondasi\bin` (verified against `SHA256SUMS.txt`, added to
your user `PATH`), then runs `fondasi setup --all` — native Windows
installs, no WSL needed. Requires x64; ARM64 Windows falls back to WSL2
(the script tells you how).

## After installing (all systems)

Verify everything with:

```sh
fondasi doctor
```

Open a new terminal first, so the new `PATH` entry loads. To update the
CLI itself later, run `fondasi self-update`.

## Creating your application

Create a new app with `fondasi new`, picking a stack:

```sh
fondasi new go my-app      # Go + HTMX + SQLite
fondasi new rust my-app    # Rust + Axum + HTMX + SQLite
```

The scaffolder creates the `my-app` directory, renames the project, strips template-only files, and leaves you a fresh git repo — ready to run.

## Running the application

Open the new folder in your AI agent and say **"run the dev server"**. The agent starts the server with auto-reload, runs the tests, and gives you the URL — you just describe features in words.

Prefer the terminal? Every app ships with one-command dev loops:

```sh
cd my-app && make dev   # Go  -> http://localhost:8080
cd my-app && just dev   # Rust -> http://localhost:8081
```

Edit any source, template, or stylesheet and the browser refreshes — no manual restart.

## Next steps

Now that your application runs, pick a track:

- **Go:** [fondasi-go](/projects/fondasi-go) — pure-Go SQLite, fastest iteration loop.
- **Rust:** [fondasi-rust](/projects/fondasi-rust) — Axum, compile-checked templates, smaller binaries.
- **Performance:** [One Binary, One SQLite File](/guides/one-binary-one-sqlite-file) — why this architecture scales further than you think.
