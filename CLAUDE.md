# Project rules

## Git
- This folder is a clone of `actuallycedric/portfolio-v3`, not portfolio-v4. The folder name is misleading.
- Every commit and push goes to the `redesign` branch of portfolio-v3 (`origin/redesign`). Never commit to or push `main`.
- Before committing, confirm `git branch --show-current` is `redesign`.

## Dev server
- Always start the dev server so it's reachable over Tailscale: `npm run dev` on port 5173, bound to all interfaces. `vite.config.js` already sets `host: true`, `strictPort: true` and allows `.ts.net` hosts, so don't override them.
- If it isn't exposed yet, run `tailscale serve 5173`.
