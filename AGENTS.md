# Repository Guidelines

## Project Structure & Module Organization

QyWork is a Bun workspace with a TypeScript agent backend and SolidJS/Tauri clients.
- `packages/*/src/`: shared libraries, including `core`, `ai`, `agent`, `runtime`, `server`, `store`, `tools`, and `ooxml`.
- `apps/web/src/`: SolidJS components, client state, rendering, and styles; `apps/web/public/` holds static assets.
- `apps/desktop/`: Tauri shell and native Rust integrations.
- `scripts/`: development, build, release, and verification utilities.
- `docs/` and `ARCHITECTURE.md`: feature documentation and architecture. Tests generally sit beside implementation files.

## Build, Test, and Development Commands

Use Bun `1.4.2`, as pinned in `package.json`; desktop development also needs Rust and platform-specific Tauri dependencies.

- `bun install --frozen-lockfile`: install workspace dependencies.
- `bun run dev`: start coordinated desktop development.
- `bun run dev --web`: start browser-based development.
- `bun run build`: build the web client and agent sidecar.
- `bun run typecheck`: check workspace and web TypeScript types.
- `bun run check`: apply Biome formatting and lint fixes; inspect resulting changes.
- `bun run gate`: run the complete verification suite, including Office checks, sidecar compilation, and Rust checks/tests.

## Coding Style & Naming Conventions

Follow `biome.json`: two-space indentation, 100-column lines, single quotes, optional semicolons, and trailing commas. TypeScript uses strict checking; explicit `any` is prohibited by lint rules. Match neighboring files: utility modules generally use kebab-case, while Solid components use PascalCase. Keep generated `*.gen.ts` files out of manual formatting changes. Consult `CLAUDE.md` for detailed development rules.

## Testing Guidelines

Use Bun's `bun:test` framework and colocate `*.test.ts` or `*.test.tsx` files with the relevant code. Run `bun run test`, or target a file with `bun run test scripts/wsl.test.ts`. The wrapper supplies browser resolution, Solid compilation, and isolated temporary homes; do not bypass it with bare `bun test`. Add regression coverage for changed behavior. Run `bun run test:office` for Office validation and the full gate before submitting.

## Commit & Pull Request Guidelines

Follow the history's scoped Conventional Commit style, such as `fix(web): describe the correction` or `chore(release): describe the update`. Use `.github/PULL_REQUEST_TEMPLATE.md`: explain scope, motivation, and actual validation results. List third-party materials and licenses, or explicitly state none. Each contributor must provide the authorization statement required by `CONTRIBUTING.md` and `CLA.md`.
