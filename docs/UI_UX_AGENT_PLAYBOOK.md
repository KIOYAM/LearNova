# Learnova UI/UX Agent Playbook

Every agent that writes frontend code in this repository follows this page. It turns the
design skills in `.agents/skills/` into one routing rule: pick the right tool for the
job, then meet the quality floor before anything ships.

Read it before any UI, UX, layout, component, animation or visual-redesign task. `AGENTS.md`,
`CLAUDE.md` and `knowledge.md` each point here, so Claude Code, OpenCode, Freebuff, Codex
and Cursor all load the same rules.

## 1. Before writing any UI code

1. **Read what exists first.** Look at `tailwind.config.js`, the tokens and primitives in
   `src/ui.tsx`, `src/index.css`, and the page or component the change sits next to.
   Match their spacing, type scale, colour tokens and card/button shapes. Never invent a
   second palette, a second type scale or a second card style beside the existing one.
2. **Never invent content.** No fake metrics, testimonials, prices, student counts or copy.
   Use real values from the API or the codebase, or leave the value out. This repository
   already returns real numbers everywhere; a hardcoded marketing number is a bug.
3. **Pick one tool for the job, below, and load it before writing layout code.** Load a
   skill by name (Claude Code `/name`, OpenCode and Freebuff `skill`), and read its
   `SKILL.md` first.

| Task | Tool |
| --- | --- |
| A new page, brand layout or theme exploration | `hallmark` — `.agents/skills/hallmark/SKILL.md` |
| Polishing or redesigning an existing screen that looks AI-generated | `unslop` — `.agents/skills/unslop/SKILL.md` (CC-BY-4.0, keep credit to @heydamir) |
| A new pointer-reactive isometric line figure (one self-contained HTML file) | `hairline-create` — `.agents/skills/hairline-create/SKILL.md` |
| An existing SVG (icon, logo, illustration) rebuilt as a Hairline figure | `hairline-adopt` — `.agents/skills/hairline-adopt/SKILL.md` |
| Motion video or browser game work | `openmotion` — `.agents/skills/openmotion/SKILL.md` |
| Standard tables, forms, wizards, badges, cards | the existing components in `src/ui.tsx` first — do not add a component library for it |

`hallmark` is for new work: it must not restyle an existing screen unless the user asks
for Hallmark by name. Use `unslop` for existing screens.

## 2. Unslop: the nine passes, in order

When the task is "polish", "clean up", "redesign" or "it looks AI-generated", run the
passes in this order and do not skip ahead:

`01 Spacing → 02 Color → 03 Icons → 04 Copy → 05 Type → 06 Layout → 07 Details → 08 Visuals → 09 Motion`

Read `.agents/skills/unslop/SKILL.md` for the exact checks in each pass. Finish with
`09 Motion` only after the static screen is clean.

## 3. Hard quality floor — never ship without it

- **No generic AI look:** no purple/indigo glow gradients, no gradient headline text, no
  floating emoji used as icons in navigation or headers, no "New ✨" style badges, no
  glossy blobs, no uppercase tracked eyebrow labels on every section, no pulsing decoration
  and no uneven spacing between cards.
- **Real states:** loading, empty, error and disabled states exist for anything that reads
  the API, and every list that can grow has a pager (see `Pager` in `src/ui.tsx`).
- **Responsive at 375 px and 1280 px:** no horizontal overflow, no cut-off table without
  the `TableScrollHint` caption, and tap targets stay at least 44 px on mobile.
- **Accessible:** visible `:focus-visible` outlines, WCAG AA contrast for text, `aria-label`
  on icon-only buttons, and `alt` text on images.
- **Motion is optional and honest:** `prefers-reduced-motion` is respected everywhere, and
  motion never delays information.
- **The UI looks like Learnova:** the existing tokens, fonts and components, not a template.

## 4. Verify before finishing

Run and report the result of:

```bash
npm run typecheck
npm run build
```

For visual work also check the real page: start `npm run dev`, open it at 127.0.0.1:5173,
and inspect at 375 px and 1280 px. If Playwright or a browser is unavailable, say the page
was not visually checked — do not claim it was. `unslop` ships `sloplint.mjs`, which needs
`puppeteer-core` plus Chrome; use it only when it is already installed.

## 5. Installed, optional and manual steps

**Installed** (`.agents/skills/`, mirrored to `.claude/skills/` by `npm run sync:skills`):
`hallmark`, `unslop`, `hairline-create`, `hairline-adopt`, `openmotion`.

**Also available as packages, not added to this project:**

- **Hairline runtime** — `npm i @lucasmarkes/hairline` (0.5.1). The skills generate
  standalone HTML figures, so the project app does not need this dependency; add it only
  when a figure is to be embedded in the React app, and only when the user asks.
- **Astryx by Meta** — `npx @astryxdesign/cli` (0.7.17), a StyleX-based React 19 design
  system. Compatible with this repo (React 19.0, Node 22.16), but its `init` replaces the
  Tailwind token setup, so it is **not initialized**. The `npm run astryx` script is wired
  for when the project deliberately adopts it; until then use the existing `src/ui.tsx`
  primitives. Docs: <https://github.com/meta/astryx>.
- **21st.dev CLI / MCP** — `@21st-dev/cli` (1.18.1) for component search and UI review.
  It needs `21st login` first (free tier: unlimited search, 2 component installs per day).
  Manual step:

  ```bash
  npx @21st-dev/cli login
  npx @21st-dev/cli install-skill
  ```

  Never commit an API key or token; keep it in the tool's own store or `.dev.vars`.

**MCP wiring:** this repository has no `.mcp.json` or `opencode.json`. Add an MCP entry only
when the user asks for one, using the command and transport from the tool's own README
(21st.dev: `21st.dev/mcp`; Astryx: its CLI docs), and ask before editing an existing
config. Never overwrite unrelated servers or hardcode a secret in a committed file.

## 6. Keeping the cross-agent mirror in sync

`.agents/skills/` is the single source of truth. `npm run sync:skills` validates every
`SKILL.md` frontmatter and refreshes `.claude/skills/` (junctions on Windows, copies
where links are unavailable). `npm run sync:skills -- --check` verifies without writing.

Rerun it whenever a skill is added, renamed or removed, and never edit
`.claude/skills/` directly — the next sync overwrites it. The mirror is gitignored
(`.claude/skills/` in `.gitignore`), so a fresh clone runs `npm run sync:skills` once.
