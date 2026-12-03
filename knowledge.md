# Learnova — Project Knowledge

The shared instructions for every agent live in [AGENTS.md](AGENTS.md); `CLAUDE.md` keeps
the same rules for Claude Code and `docs/UI_UX_AGENT_PLAYBOOK.md` holds the UI/UX workflow.

## UI/UX work

For any UI, UX, layout, component, animation or visual-redesign task, read
`docs/UI_UX_AGENT_PLAYBOOK.md` and load the matching skill from `.agents/skills/`
(mirrored into `.claude/skills/` by `npm run sync:skills`):

- `hallmark` — new pages, layouts and theme direction. Not for restyling an existing screen.
- `unslop` — audit and polish of an existing screen (CC-BY-4.0, keep credit to @heydamir).
- `hairline-create` / `hairline-adopt` — pointer-reactive isometric line figures.
- `openmotion` — motion video and browser game work.

Use the existing components in `src/ui.tsx` and the tokens in `tailwind.config.js` first;
never invent a second palette, type scale or card style.
