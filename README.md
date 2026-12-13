# Mandrii Studio

Personal blog and creator studio for [mandrii.com](https://mandrii.com).

## Set up on a new machine

1. Clone the repo.
2. Install the OpenSpec CLI (these files were generated with 2.3.0): see [OpenSpec](https://github.com/Fission-AI/OpenSpec). Check with `openspec --version`.
3. Open the project in your AI tool and trust the workspace; untrusted workspaces don't load project skills or steering.

4. Install Node 26 (an `.nvmrc` is included: run `nvm use`), then `npm install` in the repo root.

Nothing else is needed: the Superpowers and OpenSpec skills are committed in `.agents/skills/`.

## Services

- `api/`: HTTP API (posts, health). How to run and test it: [api/README.md](api/README.md).

## How work is done

- Agent rules and the development workflow: `AGENTS.md`.
- Specs and changes: `openspec/`. Project context for OpenSpec: `openspec/config.yaml`.
- Ideas for later: `docs/backlog.md`.
- Updating skills or adding another AI tool: `.agents/superpowers/README.md`.

## Licence

The code is MIT-licensed (see `LICENSE`). Posts, images, videos and other content, and the Mandrii name and logo, are © Andrii Maglovanyi, all rights reserved, and are not covered by the MIT licence.

The vendored Superpowers skills in `.agents/skills/` are © Jesse Vincent, under their own MIT licence (`.agents/superpowers/LICENSE`).
