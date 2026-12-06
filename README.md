# Inkling One-Shots

A collection of one-shot browser demos built by [inkling](https://github.com/stevemurr) — no
backend, no accounts, all client-side. Hosted on GitHub Pages.

**Live site:** https://stevemurr.github.io/inkling-oneshots/

## Demos

| Demo | Stack | Notes |
| ---- | ----- | ----- |
| [Tic-Tac-Forever](tic-tac-forever/) | Vanilla JS | Tic-tac-toe where every draw grows the board + stacks a complication. |
| [Tetris — Neon Clone](tetris-clone/) | Vanilla JS/Canvas | Dependency-free neon Tetris (hold, ghost, next queue, high score). |
| [CineForge (Video Editor)](video-editor/) | React + Vite | Multi-track video editor — timeline, preview, WebM export. |
| [Notion Clone](notion-clone/) | React + Vite | Local-first block-based workspace with slash commands + Markdown export. |
| [Comfy Clone](comfy-clone/) | React + Vite + React Flow | Node-based ComfyUI-style image/video generation (deterministic mock runner). |

## How it works

Each demo lives in its own subfolder of this repo; the root `index.html` is the hub page with
links. The three Vite apps are built with a relative base (`./`) so they work from any subpath.
Everything is static — no server required.

## Notes

- The demos are one-off, experimental builds — expect limitations and rough edges (games are
  polished; the rest is a snapshot of the build at the time).
- Source for the full projects (with tests and dev tooling) lives in the parent projects in
  `stevemurr/`; this repo is the hosted mirror.
- `tic-tac-forever/` and `tetris-clone/` are deployed as-is (no build step); the Vite apps are
  rebuilt with `vite build --base=./` and their `dist/` output copied in.
