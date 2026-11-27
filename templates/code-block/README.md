# Code block template

A tiny mod that shows something of your own in the CCCustomized dashboard. CCCustomized must be installed.

## The easy way

Ask Claude: "make me a code block that shows ...". Claude copies this folder to `~/.claude/skills/<name>/`, edits it, and Claude Code loads it by itself.

## By hand

1. Copy this folder to `~/.claude/skills/<your-block-name>/` and change `"name"` in `.claude-plugin/plugin.json` to the same name.
2. Edit the three marked parts of `hooks/register.ts`: the block, how often it refreshes, and what it shows.
3. Start a new session. The block appears in the dashboard (`/dashboard`).

## Good to know

- This is your own code and runs with the full powers of a Claude Code mod: files, commands and the network. Only install code blocks you trust, and keep each one to what its block needs.
- CCCustomized checks everything a code block sends. A code block can only change the blocks it made, at most 8, and can never change your look.
