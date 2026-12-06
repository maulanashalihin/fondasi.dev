//! fondasi — one CLI for fondasi Go and Rust projects.
//!
//! setup: install toolchains + scaffolders (idempotent)
//! new:   scaffold an app, then hand the dev server to your AI agent
//! doctor: report tool status
//! self-update: replace this binary from the latest cli-v* GitHub release

use std::env;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{bail, Context, Result};
use clap::{Parser, Subcommand};
use console::{style, Term};

const GO_MIN: &str = "1.26";
const RUST_MIN: &str = "1.85";
const REPO: &str = "maulanashalihin/fondasi.dev";
const FONDASI_NEW_REPO: &str = "https://github.com/maulanashalihin/fondasi-rust";
const GO_SCRIPTS_NEW: &str = "github.com/maulanashalihin/fondasi/scripts/new@latest";

#[derive(Parser)]
#[command(name = "fondasi", version, about = "Set up and scaffold fondasi Go/Rust projects")]
struct Cli {
    #[command(subcommand)]
    cmd: Option<Cmd>,
}

#[derive(Subcommand)]
enum Cmd {
    /// Install toolchains + scaffolders (skips what you have)
    Setup {
        /// Only the Go stack
        #[arg(long)]
        go: bool,
        /// Only the Rust stack
        #[arg(long)]
        rust: bool,
        /// Both stacks (default)
        #[arg(long)]
        all: bool,
        /// Print the plan without changing anything
        #[arg(long)]
        dry_run: bool,
    },
    /// Scaffold a new app: fondasi new <go|rust> [name...]
    New {
        /// Stack: go or rust
        stack: Option<String>,
        /// Passed through to the scaffolder
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        args: Vec<String>,
    },
    /// Check every tool, report status
    Doctor,
    /// Update this binary from the latest cli-v* release
    SelfUpdate {
        /// Only check, don't install
        #[arg(long)]
        check: bool,
    },
}

fn use_color() -> bool {
    env::var_os("NO_COLOR").is_none() && console::colors_enabled_stderr()
}

fn say(msg: &str) {
    let _ = writeln!(Term::stderr(), "{} {msg}", style("fondasi:").green());
}

fn ok(msg: &str) {
    let _ = writeln!(
        Term::stderr(),
        "{}   {} {}",
        style("fondasi:").green(),
        style("[ok]").green(),
        msg
    );
}

fn busy(msg: &str) {
    let _ = writeln!(
        Term::stderr(),
        "{}   {} {}",
        style("fondasi:").green(),
        style("[..]").yellow(),
        msg
    );
}

fn miss(msg: &str) {
    let _ = writeln!(
        Term::stderr(),
        "{}   {} {}",
        style("fondasi:").green(),
        style("[MISS]").red(),
        msg
    );
}

fn skip(msg: &str) {
    let _ = writeln!(
        Term::stderr(),
        "{}   {} {}",
        style("fondasi:").green(),
        style("[--]").dim(),
        msg
    );
}

fn die(msg: &str) -> ! {
    let _ = writeln!(
        Term::stderr(),
        "{} {} {msg}",
        style("fondasi:").green(),
        style("error:").red().bold()
    );
    std::process::exit(1);
}

/// Numeric compare on major.minor: ver_num("1.85") -> 1085.
fn ver_num(v: &str) -> u64 {
    let mut it = v.split('.');
    let major = it.next().unwrap_or("0").parse::<u64>().unwrap_or(0);
    let minor = it.next().unwrap_or("0").parse::<u64>().unwrap_or(0);
    major * 1000 + minor
}

fn ver_ge(have: &str, need: &str) -> bool {
    ver_num(have) >= ver_num(need)
}

fn cmd_output(prog: &str, args: &[&str]) -> Option<String> {
    Command::new(prog)
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_string())
}

/// "go version go1.27.4 darwin/arm64" -> "1.27"
fn go_ver() -> Option<String> {
    cmd_output("go", &["version"]).and_then(|s| {
        s.split_whitespace()
            .nth(2)?
            .strip_prefix("go")
            .map(|v| v.split('.').take(2).collect::<Vec<_>>().join("."))
    })
}

fn rust_ver() -> Option<String> {
    cmd_output("cargo", &["--version"]).and_then(|s| {
        s.split_whitespace()
            .nth(1)
            .map(|v| v.split('.').take(2).collect::<Vec<_>>().join("."))
    })
}

fn download(url: &str, dest: &Path) -> Result<()> {
    let mut resp = ureq::get(url)
        .header("User-Agent", "fondasi-cli")
        .call()
        .with_context(|| format!("download failed: {url}"))?;
    let mut file = fs::File::create(dest)
        .with_context(|| format!("cannot write {}", dest.display()))?;
    io::copy(&mut resp.body_mut().as_reader(), &mut file)?;
    Ok(())
}

fn sha256_file(path: &Path) -> Result<String> {
    use sha2::{Digest, Sha256};
    let bytes =
        fs::read(path).with_context(|| format!("cannot read {}", path.display()))?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let out = hasher.finalize();
    Ok(out.iter().map(|b| format!("{b:02x}")).collect())
}

fn home_dir() -> PathBuf {
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
}

fn on_windows() -> bool {
    cfg!(windows)
}

// ---------------------------------------------------------------------------
// setup
// ---------------------------------------------------------------------------

fn install_go(version: &str) -> Result<()> {
    let os = if cfg!(target_os = "macos") {
        "darwin"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else if cfg!(windows) {
        "windows"
    } else {
        bail!("no prebuilt Go for {}", env::consts::OS);
    };
    let arch = match env::consts::ARCH {
        "aarch64" => "arm64",
        "x86_64" => "x86",
        other => bail!("no prebuilt Go for {other}"),
    };
    // Map to Go's arch names.
    let arch = if arch == "x86" { "amd64" } else { arch };
    let ext = if cfg!(windows) { "zip" } else { "tar.gz" };
    let name = format!("go{version}.{os}-{arch}.{ext}");
    let tmp = env::temp_dir().join(&name);
    busy(&format!("downloading Go {version} ({os}/{arch})"));
    download(&format!("https://go.dev/dl/{name}"), &tmp)?;
    let home = home_dir();
    if cfg!(windows) {
        busy("extracting Go to %USERPROFILE%\\go");
        let file = fs::File::open(&tmp)?;
        let mut zip = zip::ZipArchive::new(file)?;
        zip.extract(&home)?;
    } else {
        busy("extracting Go to ~/go (no sudo, no system paths touched)");
        let file = fs::File::open(&tmp)?;
        let gz = flate2::read::GzDecoder::new(file);
        let mut tar = tar::Archive::new(gz);
        let _ = fs::remove_dir_all(home.join("go"));
        tar.unpack(&home)?;
    }
    let _ = fs::remove_file(&tmp);
    Ok(())
}

fn setup_go(dry_run: bool) -> Result<()> {
    let want: String =
        env::var("FONDASI_GO_VERSION").unwrap_or_else(|_| "latest".to_string());
    match go_ver() {
        Some(have) if ver_ge(&have, GO_MIN) => {
            ok(&format!("Go {have} (needs >= {GO_MIN})"));
            return Ok(());
        }
        Some(have) => {
            let gobin = which_go();
            match gobin {
                Some(p)
                    if Path::new(&p).starts_with(home_dir().join("go")) => {
                    busy(&format!("Go {have} is older than {GO_MIN} — upgrading in ~/go"));
                }
                _ => bail!("Go {have} is older than {GO_MIN} — upgrade it (https://go.dev/dl), then re-run"),
            }
        }
        None => busy("installing Go into ~/go (no sudo, no system paths touched)"),
    }
    let version = if want == "latest" {
        if dry_run {
            "<latest-stable>".to_string()
        } else {
            busy("resolving latest stable Go");
            let text = ureq::get("https://go.dev/VERSION?text")
                .header("User-Agent", "fondasi-cli")
                .call()?
                .body_mut()
                .read_to_string()?;
            let v = text.trim().strip_prefix("go").unwrap_or(text.trim());
            if v.is_empty() {
                bail!("could not resolve latest Go version");
            }
            v.to_string()
        }
    } else {
        want
    };
    if dry_run {
        say(&format!("dry run: would install Go {version}"));
        return Ok(());
    }
    install_go(&version)?;
    ok(&format!(
        "Go {} ({})",
        go_ver().unwrap_or_default(),
        which_go().unwrap_or_default()
    ));
    Ok(())
}

fn which_go() -> Option<String> {
    cmd_output(
        if on_windows() { "where" } else { "command" },
        if on_windows() {
            &["go"]
        } else {
            &["-v", "go"]
        },
    )
    .or_else(|| {
        // `command -v` prints to stdout; the helper above handles it.
        // Fallback: search PATH manually.
        env::var_os("PATH").and_then(|paths| {
            env::split_paths(&paths).find_map(|p| {
                let exe = if on_windows() { "go.exe" } else { "go" };
                let full = p.join(exe);
                full.is_file().then(|| full.display().to_string())
            })
        })
    })
}

fn run_rustup(args: &[&str]) -> Result<()> {
    let status = Command::new("rustup").args(args).status()?;
    if !status.success() {
        bail!("rustup {} failed", args.join(" "));
    }
    Ok(())
}

fn setup_rust(dry_run: bool) -> Result<()> {
    let git_ref = env::var("FONDASI_REF").unwrap_or_else(|_| "main".to_string());
    match rust_ver() {
        Some(have) if ver_ge(&have, RUST_MIN) => {
            ok(&format!("Rust {have} (needs >= {RUST_MIN})"));
        }
        Some(have) => {
            busy(&format!("Rust {have} is older than {RUST_MIN} — updating via rustup"));
            if dry_run {
                say("dry run: would run: rustup update stable");
            } else {
                run_rustup(&["update", "stable"])?;
            }
        }
        None => {
            busy("installing Rust via rustup (one time, takes a few minutes)");
            if dry_run {
                say("dry run: would run rustup installer (stable, minimal profile)");
            } else if on_windows() {
                let tmp = env::temp_dir().join("rustup-init.exe");
                download(
                    "https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe",
                    &tmp,
                )?;
                let status = Command::new(&tmp)
                    .args(["-y", "--profile", "minimal", "--default-toolchain", "stable"])
                    .status()?;
                if !status.success() {
                    bail!("rustup-init.exe failed");
                }
            } else {
                let tmp = env::temp_dir().join("rustup-init.sh");
                download(
                    "https://sh.rustup.rs",
                    &tmp,
                )?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let mut perms = fs::metadata(&tmp)?.permissions();
                    perms.set_mode(0o755);
                    fs::set_permissions(&tmp, perms)?;
                }
                let status = Command::new("sh")
                    .arg(&tmp)
                    .args(["-s", "--", "-y", "--profile", "minimal", "--default-toolchain", "stable"])
                    .status()?;
                if !status.success() {
                    bail!("rustup installer failed");
                }
            }
            if !dry_run {
                ok(&format!(
                    "Rust {}",
                    rust_ver().unwrap_or_default()
                ));
            }
        }
    }

    // just
    if cmd_output("just", &["--version"]).is_some() {
        ok(&format!(
            "just {}",
            cmd_output("just", &["--version"])
                .unwrap_or_default()
                .split_whitespace()
                .nth(1)
                .unwrap_or("")
        ));
    } else if cfg!(target_os = "macos") && cmd_output("brew", &["--version"]).is_some() {
        busy("installing just via Homebrew");
        if !dry_run {
            let status = Command::new("brew").args(["install", "just"]).status()?;
            if !status.success() {
                bail!("brew install just failed");
            }
        }
        ok("just installed");
    } else if on_windows() {
        busy("installing just via winget");
        if !dry_run {
            let status = Command::new("winget")
                .args(["install", "-e", "--id", "Casey.Just", "--accept-source-agreements"])
                .status()?;
            if !status.success() {
                bail!("winget install just failed — install it manually, then re-run");
            }
        }
        ok("just installed");
    } else {
        busy("installing just via cargo (takes about a minute)");
        if !dry_run {
            let status = Command::new("cargo")
                .args(["install", "just", "--locked"])
                .status()?;
            if !status.success() {
                bail!("cargo install just failed");
            }
        }
        ok("just installed");
    }

    // fondasi-new scaffolder (always refresh: a stale scaffolder scaffolds a stale template).
    busy(&format!(
        "installing fondasi-new from maulanashalihin/fondasi-rust@{git_ref} (compiles once, takes a few minutes)"
    ));
    if !dry_run {
        let mut cmd = Command::new("cargo");
        cmd.args(["install", "--force", "--git", FONDASI_NEW_REPO]);
        if git_ref != "main" {
            // NOTE: no --rev for the default branch — cargo resolves HEAD
            // itself (--rev <branch> can fail against cargo's git cache).
            cmd.args(["--rev", &git_ref]);
        }
        cmd.arg("fondasi-new");
        let status = cmd.status()?;
        if !status.success() {
            bail!("cargo install fondasi-new failed");
        }
        ok(&format!(
            "fondasi-new {}",
            cmd_output("fondasi-new", &["--version"]).unwrap_or_default()
        ));
    }
    Ok(())
}

fn cmd_setup(go: bool, rust: bool, all: bool, dry_run: bool) -> Result<()> {
    let stack = if go {
        "go"
    } else if rust {
        "rust"
    } else if all {
        "all"
    } else {
        "all"
    };
    if dry_run {
        say(&format!("dry run — stack: {stack} (nothing will be installed)"));
        return Ok(());
    }
    if Command::new("git").arg("--version").output().is_err() {
        die("git is required (https://git-scm.com/downloads)");
    }
    say(&format!(
        "{}",
        style(format!("setting up your machine — {stack} stack(s)")).bold()
    ));
    if stack == "go" || stack == "all" {
        setup_go(dry_run)?;
        let has_make = cmd_output("make", &["--version"]).is_some()
            || cmd_output("gmake", &["--version"]).is_some();
        if has_make {
            ok("make (optional, present)");
        } else {
            say("note: make not found (optional) — inside your Go app run 'go run ./scripts/dev <cmd>' instead");
        }
    }
    if stack == "rust" || stack == "all" {
        setup_rust(dry_run)?;
        #[cfg(unix)]
        {
            if let Ok(path) = env::var("PATH") {
                let cargo_bin = home_dir().join(".cargo/bin");
                let in_path = env::split_paths(&path).any(|p| p == cargo_bin);
                if !in_path {
                    say("one PATH tweak for future shells (e.g. in ~/.zshrc):");
                    say("  export PATH=\"$HOME/.cargo/bin:$PATH\"");
                }
            }
        }
    }
    say("");
    say(&format!(
        "{} Scaffold an app:",
        style("You're all set!").green().bold()
    ));
    match stack {
        "go" => say(&format!("  {} {}", style("fondasi new go my-app").cyan(), "")),
        "rust" => say(&format!("  {}", style("fondasi new rust my-app").cyan())),
        _ => {
            say(&format!(
                "  {}      {}",
                style("fondasi new go my-app").cyan(),
                style("# Go").dim()
            ));
            say(&format!(
                "  {}    {}",
                style("fondasi new rust my-app").cyan(),
                style("# Rust").dim()
            ));
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// new
// ---------------------------------------------------------------------------

fn prompt_stack() -> Result<String> {
    let mut term = Term::stderr();
    if term.is_term() {
        let _ = write!(term, "fondasi: new app — pick a stack [go/rust]: ");
        let line = term.read_line()?.trim().to_lowercase();
        if !line.is_empty() {
            return Ok(line);
        }
    }
    bail!("usage: fondasi new <go|rust> [name...]");
}

fn new_tip(dev_cmd: &str, port: u16, dir: &str) {
    say("");
    say(&format!(
        "{} Your app is in {}.",
        style("Done!").green().bold(),
        style(format!("./{dir}")).cyan()
    ));
    say("Most comfortable way to develop: open this folder in your AI agent");
    say(&format!(
        "and say {} — it starts the server, runs the",
        style("\"run the dev server\"").cyan()
    ));
    say("tests, and gives you the URL. You just describe features in words.");
    say(&format!(
        "Prefer the terminal? {}   {}",
        style(format!("cd {dir} && {dev_cmd}")).cyan(),
        style(format!("-> http://localhost:{port}")).dim()
    ));
}

fn cmd_new(stack: Option<String>, args: Vec<String>) -> Result<()> {
    let stack = match stack {
        Some(s) if !s.is_empty() => s.to_lowercase(),
        _ => prompt_stack()?,
    };
    match stack.as_str() {
        "go" | "golang" => {
            if go_ver().is_none() {
                die("Go not found — run: fondasi setup --go");
            }
            let status = Command::new("go")
                .args(["run", GO_SCRIPTS_NEW])
                .args(&args)
                .status()?;
            if !status.success() {
                die("scaffolder failed — fix the error above and try again");
            }
            let dir = args.first().map(|s| s.as_str()).unwrap_or("my-app");
            let dir = if dir.starts_with('-') { "my-app" } else { dir };
            new_tip("make dev", 8080, dir);
        }
        "rust" => {
            if cmd_output("fondasi-new", &["--version"]).is_none() {
                die("fondasi-new not found — run: fondasi setup --rust");
            }
            let status = Command::new("fondasi-new").args(&args).status()?;
            if !status.success() {
                die("scaffolder failed — fix the error above and try again");
            }
            let dir = args.first().map(|s| s.as_str()).unwrap_or("my-app");
            let dir = if dir.starts_with('-') { "my-app" } else { dir };
            new_tip("just dev", 8081, dir);
        }
        other => die(&format!("unknown stack: {other} (use go or rust)")),
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// doctor
// ---------------------------------------------------------------------------

fn cmd_doctor() {
    say("tool status:");
    match go_ver() {
        Some(v) => ok(&format!("go {v}")),
        None => miss("go (fondasi setup --go)"),
    }
    match rust_ver() {
        Some(v) => ok(&format!("rust {v}")),
        None => miss("rust (fondasi setup --rust)"),
    }
    match cmd_output("just", &["--version"]) {
        Some(v) => ok(&format!(
            "just {}",
            v.split_whitespace().nth(1).unwrap_or("")
        )),
        None => miss("just (comes with fondasi setup --rust)"),
    }
    if cmd_output("fondasi-new", &["--version"]).is_some() {
        ok("fondasi-new (rust scaffolder)");
    } else {
        miss("fondasi-new (fondasi setup --rust)");
    }
    match cmd_output("git", &["--version"]) {
        Some(v) => ok(&format!(
            "git {}",
            v.split_whitespace().nth(2).unwrap_or("")
        )),
        None => miss("git"),
    }
    if cmd_output("make", &["--version"]).is_some() {
        ok("make (optional, present)");
    } else {
        skip("make (optional, missing)");
    }
}

// ---------------------------------------------------------------------------
// self-update
// ---------------------------------------------------------------------------

fn current_target() -> &'static str {
    if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        "aarch64-apple-darwin"
    } else if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        "x86_64-apple-darwin"
    } else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        "x86_64-unknown-linux-gnu"
    } else if cfg!(all(target_os = "linux", target_arch = "aarch64")) {
        "aarch64-unknown-linux-gnu"
    } else if cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        "x86_64-pc-windows-msvc"
    } else {
        "unknown"
    }
}

fn github_api(path: &str) -> Result<String> {
    Ok(ureq::get(&format!("https://api.github.com{path}"))
        .header("User-Agent", "fondasi-cli")
        .header("Accept", "application/vnd.github+json")
        .call()?
        .body_mut()
        .read_to_string()?)
}

/// Minimal JSON field extractor (avoids a serde dependency for two fields).
fn json_field(json: &str, key: &str) -> Option<String> {
    let pat = format!("\"{key}\"");
    let mut rest = json;
    loop {
        let i = rest.find(&pat)?;
        let after = rest[i + pat.len()..].trim_start();
        let after = after.strip_prefix(':')?.trim_start();
        if after.starts_with('"') {
            let mut out = String::new();
            let mut esc = false;
            for c in after[1..].chars() {
                if esc {
                    out.push(c);
                    esc = false;
                } else if c == '\\' {
                    esc = true;
                } else if c == '"' {
                    return Some(out);
                } else {
                    out.push(c);
                }
            }
            return None;
        }
        rest = &after[1.min(after.len())..];
    }
}

fn latest_cli_release() -> Result<(String, String)> {
    // Paginated release list; first tag starting with cli-v wins.
    for page in 1..=3 {
        let json = github_api(&format!("/repos/{REPO}/releases?per_page=30&page={page}"))?;
        // crude split on release objects by "tag_name"
        let mut rest = json.as_str();
        while let Some(i) = rest.find("\"tag_name\"") {
            let chunk = &rest[i..];
            if let Some(tag) = json_field(chunk, "tag_name") {
                if tag.starts_with("cli-v") {
                    // html_url -> browser download base; use tag to build asset URLs.
                    return Ok((tag.clone(), tag));
                }
            }
            rest = &chunk[10..];
        }
        if !json.contains("\"tag_name\"") {
            break;
        }
    }
    bail!("no cli-v* release found")
}

fn cmd_self_update(check: bool) -> Result<()> {
    let current = env!("CARGO_PKG_VERSION");
    busy("checking for updates");
    let (tag, _) = latest_cli_release()?;
    let latest = tag.trim_start_matches("cli-v");
    say(&format!("installed: fondasi {current} — latest: {latest} ({tag})"));
    if ver_num(latest) <= ver_num(current) {
        ok("already up to date");
        return Ok(());
    }
    if check {
        say("run: fondasi self-update");
        return Ok(());
    }
    let target = current_target();
    if target == "unknown" {
        bail!("no prebuilt binary for this platform — build from source (fondasi.dev/cli)");
    }
    let ext = if cfg!(windows) { "zip" } else { "tar.gz" };
    let asset = format!("fondasi-{target}.{ext}");
    let base = format!("https://github.com/{REPO}/releases/download/{tag}");
    let tmp = env::temp_dir();
    let arc = tmp.join(&asset);
    let sum = tmp.join("SHA256SUMS.txt");
    busy(&format!("downloading {asset}"));
    download(&format!("{base}/{asset}"), &arc)?;
    download(&format!("{base}/SHA256SUMS.txt"), &sum)?;
    let sums = fs::read_to_string(&sum)?;
    let expected = sums
        .lines()
        .find_map(|l| {
            let mut it = l.split_whitespace();
            let hash = it.next()?;
            let name = it.next()?.trim_start_matches('*');
            (name == asset).then(|| hash.to_lowercase())
        })
        .with_context(|| format!("{asset} not listed in SHA256SUMS.txt"))?;
    let actual = sha256_file(&arc)?;
    if actual != expected {
        bail!("SHA-256 mismatch for {asset} (expected {expected}, got {actual}) — refusing to install");
    }
    busy("verified — installing");
    let bin_name = if cfg!(windows) { "fondasi.exe" } else { "fondasi" };
    let staged = tmp.join(bin_name);
    let _ = fs::remove_file(&staged);
    if cfg!(windows) {
        let file = fs::File::open(&arc)?;
        let mut zip = zip::ZipArchive::new(file)?;
        let mut entry = zip.by_name(bin_name)?;
        let mut out = fs::File::create(&staged)?;
        io::copy(&mut entry, &mut out)?;
    } else {
        let file = fs::File::open(&arc)?;
        let gz = flate2::read::GzDecoder::new(file);
        let mut tar = tar::Archive::new(gz);
        tar.unpack(&tmp)?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = fs::metadata(&staged)?.permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&staged, perms)?;
    }
    self_replace::self_replace(&staged)?;
    let _ = fs::remove_file(&staged);
    let _ = fs::remove_file(&arc);
    let _ = fs::remove_file(&sum);
    ok(&format!("updated to fondasi {latest}"));
    Ok(())
}

// ---------------------------------------------------------------------------

fn main() {
    if !use_color() {
        console::set_colors_enabled(false);
    }
    let cli = Cli::parse();
    let res = match cli.cmd {
        None => {
            say("Set up and scaffold fondasi Go/Rust projects. Try:");
            say("  fondasi setup [--go|--rust|--all]   install toolchains + scaffolders");
            say("  fondasi new <go|rust> [name...]     scaffold a new app");
            say("  fondasi doctor                      check every tool");
            say("  fondasi self-update                 update this binary");
            Ok(())
        }
        Some(Cmd::Setup { go, rust, all, dry_run }) => cmd_setup(go, rust, all, dry_run),
        Some(Cmd::New { stack, args }) => cmd_new(stack, args),
        Some(Cmd::Doctor) => {
            cmd_doctor();
            Ok(())
        }
        Some(Cmd::SelfUpdate { check }) => cmd_self_update(check),
    };
    if let Err(e) = res {
        die(&format!("{e:#}"));
    }
}
