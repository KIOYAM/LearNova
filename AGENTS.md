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

## Project Commands

- `npm run dev` — Vite dev server
- `npm run build` — Production build
- `npm run worker` — Wrangler dev server
- `npm run typecheck` — TypeScript checks
- `npm run test` — Integration tests

## Conventions

- Frontend: React 19 + Vite + Tailwind CSS
- Backend: Hono on Cloudflare Workers
- Database: Cloudflare D1 (SQLite)
- Storage: Cloudflare R2
- Mobile: Expo SDK 58 / React Native
