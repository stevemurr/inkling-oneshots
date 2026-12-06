# Inkling One-Shots

A collection of one-shot browser demos built by [inkling](https://github.com/stevemurr) — no
backend, no accounts, all client-side. Hosted on GitHub Pages.

**New: [Inkling OS](modern-os/)** — every demo runs as an app inside a modern desktop: draggable,
resizable, zoomable windows, a macOS-style dock with magnification, a ⌘K launchpad, a live
menu-bar clock and a boot splash. Static, vanilla JS — no build step.

**Live site:** https://stevemurr.github.io/inkling-oneshots/

## Demos

| Demo | Stack | Notes |
| ---- | ----- | ----- |
| [Tic-Tac-Forever](tic-tac-forever/) | Vanilla JS | Tic-tac-toe where every draw grows the board + stacks a complication. |
| [Tetris — Neon Clone](tetris-clone/) | Vanilla JS/Canvas | Dependency-free neon Tetris (hold, ghost, next queue, high score). |
| [2048 Echo](2048-echo/) | Vanilla JS | 2048 where every milestone adds a complication: echo ghosts, board rotation, frozen cells. |
| [Pixel Art Editor](pixel-art-editor/) | Vanilla JS/Canvas | Draw pixel art on a tiny grid — draw, fill, erase, undo — export a crisp PNG. |
| [Habit Tracker](habit-tracker/) | Vanilla JS | 16-week heatmap per habit with current streak, totals and today marking. |
| [Generative Gallery](generative-gallery/) | Vanilla JS/Canvas | Seeded procedural art — flow fields, noise landscapes, bauhaus compositions. |
| [Calendar](calendar-app/) | Vanilla JS | Local-first month view — event dots, per-day agenda, add/delete events. |
| [Mail](mail-app/) | Vanilla JS | Local-first inbox — search, star, mark-read, compose to Sent. All local. |
| [Text Editor](text-editor/) | Vanilla JS | Markdown-first writing surface — split view, live preview, .md export. |
| [Pocket DAW](daw-app/) | Vanilla JS/Web Audio | Tiny drum machine & step sequencer — 4 instruments, 16-step loops, live tempo. |
| [Inkling Retro OS](retro-os/) | Vanilla JS | Tiny 80s-Macintosh-style desktop — boot sequence, lavender desktop with brand pattern, classic menu bar, centered dock, command palette (⌘K), draggable windowed apps, terminal with a command parser, sticky notes, live menu-bar clock, `#<app-id>` deep links. |
| [Inkling OS](modern-os/) | Vanilla JS | Modern desktop running all fourteen demos as windowed apps — draggable/resizable windows, traffic lights, macOS-style dock with magnification, ⌘K launchpad, live menu-bar clock, boot splash, `#<app-id>` deep links — plus two built-in system apps: a File Browser (repo file tree + content viewer) and a Terminal (vendored Wanix & rc.wasm shell). |
| [CineForge (Video Editor)](video-editor/) | React + Vite | Multi-track video editor — timeline, preview, WebM export. |
| [Notion Clone](notion-clone/) | React + Vite | Local-first block-based workspace with slash commands + Markdown export. |
| [Comfy Clone](comfy-clone/) | React + Vite + React Flow | Node-based ComfyUI-style image/video generation (deterministic mock runner). |

## How it works

Each demo lives in its own subfolder of this repo; the root `index.html` is the hub page with
links. The three Vite apps are built with a relative base (`./`) so they work from any subpath.
Everything is static — no server required.

`modern-os/` is the desktop itself: it loads every demo as a same-origin iframe app inside its own
windowed desktop, so all demos (including localStorage-backed ones) run unchanged inside it. Two
built-in system apps are inline: the File Browser (a repo file tree + content viewer, with a light
Markdown preview and one-click app launch) and the Terminal (a vendored Wanix WASM runtime booted
on `rc.wasm` — no server required).

## Notes

- The demos are one-off, experimental builds — expect limitations and rough edges (games are
  polished; the rest is a snapshot of the build at the time).
- Source for the full projects (with tests and dev tooling) lives in the parent projects in
  `stevemurr/`; this repo is the hosted mirror.
- All eleven vanilla-JS demos (`tic-tac-forever`, `tetris-clone`, `2048-echo`, `pixel-art-editor`,
  `habit-tracker`, `generative-gallery`, `calendar-app`, `mail-app`, `text-editor`, `daw-app`, `retro-os`) and the
  `modern-os` desktop are deployed as-is (no build step); the Vite apps are rebuilt with
  `vite build --base=./` and their `dist/` output copied in.
