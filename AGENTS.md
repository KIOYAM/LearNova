# Learnova — Agent Instructions

This is the Learnova multi-role learning platform (React + Vite frontend, Hono on Cloudflare Workers, D1, R2, React Native mobile).

## Available Skills

### OpenMotion

The [OpenMotion](https://github.com/nexu-io/openmotion) skill is installed at `.agents/skills/openmotion/SKILL.md` and is available to all agents that read project skills (OpenCode, Freebuff, Claude Code, Codex, Cursor, and others).

OpenMotion is an agentic video studio skill for creating, recreating, and editing motion graphics videos. It provides:
- Five creative video entry points: production, director, template-to-video, recreate, and video-to-template
- MCP integration for motion video creation and export
- Template library with 300+ Motion.md guides

**Usage:** Invoke the skill by name (`openmotion`) or reference its SKILL.md. For OpenCode and Freebuff, the skill is discovered automatically from `.agents/skills/openmotion/`.

### Design & UI/UX skills

Installed in `.agents/skills/` (OpenCode, Freebuff, Codex, Cursor) and mirrored into
`.claude/skills/` (Claude Code) by `npm run sync:skills`:

| Skill | Path | Use it when |
| --- | --- | --- |
| `hallmark` | `.agents/skills/hallmark/SKILL.md` | A new page, brand layout or theme exploration. Never on an existing design unless the user names Hallmark. |
| `unslop` | `.agents/skills/unslop/SKILL.md` | Polishing or redesigning an existing screen that looks AI-generated (CC-BY-4.0 — keep credit to @heydamir). |
| `hairline-create` | `.agents/skills/hairline-create/SKILL.md` | A new pointer-reactive isometric line figure, shipped as one HTML file. |
| `hairline-adopt` | `.agents/skills/hairline-adopt/SKILL.md` | An existing SVG (icon, logo, illustration) rebuilt as a Hairline figure. |

**Routing rule — UI, UX, layout, component, animation or visual-redesign work:** read
[`docs/UI_UX_AGENT_PLAYBOOK.md`](docs/UI_UX_AGENT_PLAYBOOK.md) and load the matching skill
from the table above before writing frontend code. Use the existing `src/ui.tsx` primitives
and `tailwind.config.js` tokens first; never invent a second palette or card style.

Optional, not installed (this project keeps Tailwind): Astryx (`npm run astryx`, React 19 +
StyleX) and the 21st.dev component CLI/MCP (`npx @21st-dev/cli login`). The playbook records
the commands, the MCP notes and why they are not initialised here.

## Project Commands

- `npm run dev` — Vite dev server
- `npm run build` — Production build
- `npm run worker` — Wrangler dev server
- `npm run typecheck` — TypeScript checks
- `npm run test` — Integration tests
- `npm run sync:skills` — Validate agent skills and mirror `.agents/skills/` into `.claude/skills/`
- `npm run astryx` — On-demand Astryx CLI (opt-in; not initialised in this project)

## Conventions

- Frontend: React 19 + Vite + Tailwind CSS
- Backend: Hono on Cloudflare Workers
- Database: Cloudflare D1 (SQLite)
- Storage: Cloudflare R2
- Mobile: Expo SDK 58 / React Native
