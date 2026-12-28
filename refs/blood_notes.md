# Blood Reference Notes (v0.0.25)

> Pre-alpha notice: Blood has no backward compatibility before 1.0. Verify against the installed compiler (`blood guide`, `blood check`, `blood test`) rather than trusting older web snippets or Rust habits.

## 1. Official Links & Offline Docs
- **Upstream Repo & Packages:** https://github.com/anomalyco/blood (compiler, stdlib, `pkg/ui`, `pkg/sql`, `pkg/bsqlite`)
- **Release Notes (breaking changes / rewrites):** https://github.com/anomalyco/blood/releases
- **Official Site:** https://blood-lang.org/
- **Syntax Guide Mirror (v0.0.25):** https://blood.so/project/guide-language-guide/
- **Agent Skill File:** `skills/blood/SKILL.md` in `anomalyco/blood`
- **Offline Compiler Guides (always match installed v0.0.25):**
  - `blood guide language`
  - `blood guide ownership`
  - `blood guide effects`
  - `blood guide concurrency`
  - `blood guide traps`
  - `blood guide std`

## 2. Disambiguation Warning
- **Anomaly's Blood (`anomalyco/blood`, `blood-lang.org`)** is the language used here.
- **Ignore `jkindrix/blood` snippets:** if you see `deep handler ... for ...` or `resume(n)`, that is a completely different language.

## 3. Core Syntax & Ownership Gotchas (vs. Rust)
- **No `use` imports:** Reference paths directly (e.g., `std.sys.Fs`) or use prelude names.
- **No `as` casts:** Use explicit conversion methods (e.g., `x.to_u64()`).
- **Enum variants:** Use `.Variant` (not `::Variant`).
- **No lifetime parameters (`'a`), no GC, no hidden refcounting:** Copies are explicit via `.clone()`.
- **Three parameter modes (repeat `mut` / `move` at call sites):**
  - `x: T` — read-only borrow (default)
  - `mut x: T` — exclusive mutable borrow; caller must write `f(mut x)` (dot-method receivers infer `mut`)
  - `move x: T` — transfers ownership; caller must write `f(move x)`
- **Effects & Errors:**
  - Declare required services with `needs { std.sys.Fs }` and swap them in tests with `provide`.
  - Declare typed errors with `fails` and forward with `?`.
- **Refinement Types:** Supported natively, e.g., `type Month = u8 where self >= 1 && self <= 12`.
- **Built-in Property Testing:** `blood test` runs generated inputs and shrinks failures automatically with `--replay`.
- **Syntax Migrations:** If porting older snippets, run `blood rewrite --to 0.0.24 --from 0.0.23` (add `--apply` to write changes; `--allow-dirty` if `package.lock` changed).
- **Build Cache:** Stored in `~/.cache/blood` as of v0.0.23+.

## 4. Persistence (`sql` + `bsqlite`)
- Add `sql` and `sql.sqlite` packages to map query results directly to structs using `@derive(sql...)` and Blood's built-in SQLite (`bsqlite`).

## 5. Linux `pkg/ui` Requirements (CachyOS / Arch)
- **Toolchain & GPU:** Clang 19+, a working Vulkan driver, and `wgpu-native` v29 installed under `/usr/local`.
- **System Libraries / Dev Headers:** Wayland, XCB, `xkbcommon`, FreeType, HarfBuzz, and Fontconfig.
- **Known Linker Quirk:** Avoid pointing `wgpu-cc` wrappers into your home directory—fetched packages restrict reading files outside their own root/system paths.
- **Web alternative:** Browser targets use `ui.web` instead of `pkg/ui`.

