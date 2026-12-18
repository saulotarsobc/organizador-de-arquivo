# Repository Guidelines

## Project Structure & Module Organization

- `src/` is the React and Mantine renderer. Routes live in `src/pages/`, shared UI in `src/components/`, and feature code in `src/modules/accounts/` and `src/modules/payments/`.
- `backend/main.ts` starts Electron. `backend/accounts/` handles archive access, imports, renames, checklists, and recurring payments. For changes to the renderer IPC API, update `backend/preload.ts`, the corresponding main-process handler, and `src/global.d.ts` together.
- `public/` holds app icons, `demo/` holds the README screenshot, and `scripts/` and `build/` hold release tooling and NSIS installer assets.

## Build, Test, and Development Commands

Use Node.js 24.18.0 or newer and install locked dependencies with `npm ci`.

- `npm run dev` starts Vite and launches Electron.
- `npm test` runs the backend and renderer tests.
- `npm run lint` checks TypeScript and React with ESLint.
- `npm run build` type-checks the project and bundles the app into `dist/`.
- `npm run dist` generates the Electron Builder configuration, builds the app, and packages it for the current platform in `out/`. Edit `scripts/generate-electron-builder.ts` for packaging configuration changes.

## Coding Style & Naming Conventions

Use strict TypeScript, two-space indentation, double quotes, and semicolons. Follow existing naming patterns such as `MonthlyPayments.tsx` for components, `useMonthlyPayments.ts` for hooks, and `watch-period.ts` for backend modules. Keep user-facing copy in Brazilian Portuguese. Use `npx prettier --check <paths>` to check changed files or `npm run format` to format TypeScript sources.

## Testing Guidelines

Use `node:test` with `node:assert/strict`. Place `*.test.ts` files alongside modules in `backend/accounts/` and `*.test.tsx` files alongside renderer features in `src/modules/`. Use temporary directories and synthetic documents for filesystem tests. No minimum coverage threshold is configured.

## Commit & Pull Request Guidelines

Use a short, descriptive commit title such as `fix: corrige o aviso de atualização`. Keep titles within 72 characters and follow the existing `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, or `chore:` convention. Discuss larger changes in an issue first and link relevant issues in the PR. Summarize the change and how you verified it. Run tests, lint, build, and formatting checks before opening the PR. Include screenshots with synthetic data for UI changes, and update documentation when usage or configuration changes.
