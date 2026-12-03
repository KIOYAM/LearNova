# Claude Code

Read and follow [AGENTS.md](AGENTS.md) before working in this repository. It is the shared source of instructions for all Agents.

Use `CLAUDE.md` as the Claude Code instruction entry. Record future repository-rule updates here and keep them aligned with `AGENTS.md`.

## UI/UX work

For any UI, UX, layout, component, animation or visual-redesign task, read
[`docs/UI_UX_AGENT_PLAYBOOK.md`](docs/UI_UX_AGENT_PLAYBOOK.md) and load the matching skill
before writing frontend code: `hallmark` (new pages and layouts), `unslop` (polish or
redesign of an existing screen), `hairline-create` / `hairline-adopt` (isometric line
figures). The skills live in `.agents/skills/` and are mirrored into `.claude/skills/` by
`npm run sync:skills`; never edit `.claude/skills/` directly, the next sync overwrites it.
