# pet

Pets drawn in dots beside the prompt in Claude Code. A pet is as tired as the context window is full. It grows by what it learns from your work, never by time. The field needs a font with Braille characters.

If you come from 0.5: your pets move in by themselves. The hedgehog is a dragon now and the bird an eagle, each keeping its name, its notes and its vault folder.

## What it does

It walks rounds in its field, which stands at the right edge of the window over the last lines of the conversation and covers their ends; a line of dots marks its side. It eats what Claude reads and gets hungry from what Claude writes (three tokens read make up for one written); `/pet feed` gives it a portion by hand. When it is full it sleeps for three minutes or until its food falls below 30, and left alone for 15 minutes (no prompt, no stroke, no feeding by hand) while no turn is running it falls asleep too, unless it is hungry (food under 30). Asleep it is not fed. A click, a rub or `/pet pet` strokes it and wakes it.

## Installing it

At the prompt of a terminal session:

```
/plugin install pet --marketplace SmR492/claude-pet
```

Answer `y` to add the marketplace, then choose a scope: the user scope loads it in every session. From a shell:

```
claude plugin install pet --marketplace SmR492/claude-pet
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `SmR492/claude-pet`, then Add plugin.

## What it learns

It watches which files and commands the work uses and how they go, and keeps notes of that as an Obsidian vault: one for each project under `Documents/Pet/<kind>/<project>` in your home folder, and one, `_general`, for what holds everywhere. Each note is rated in stars by how often it was confirmed and how fresh it is. The stars are its skills in that project.

What it knows it tells Claude when work starts in a project. At the end of a turn it may step in: when the turn ended on a command it has seen fail and it knows what worked next, or when the check that follows edits there was left out. In a run nobody watches (`claude -p`, an SDK host) it only learns.

It never notes files under Downloads, temp or scratch folders, anything that looks private or secret, commands with keys or addresses in them, or commands that only look around (`ls`, `grep`, `echo`).

## Commands

`/pet` opens the cards. `/pet status`, `/pet notes [on|off]`, `/pet gate <on|off>`, `/pet forget`, `/pet choose <cat|dog|mouse|rabbit|eagle|phoenix|dragon>`, `/pet pet`, `/pet feed`, `/pet name <name>`, `/pet place <side|top>`, `/pet actions <on|off>`, `/pet hide`, `/pet show`.

## Working on it

`claude --plugin-dir <this folder>` runs it from its folder for one session; naming the folder in `CLAUDE_CODE_PLUGIN_DIRS` in the `env` block of `~/.claude/settings.json` does so for every session on the machine. `claude plugin validate <this folder>` and `claude plugin test <this folder>` check it.
