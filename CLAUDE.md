# CLAUDE.md

Guidance for Claude Code (claude.ai/code) in this repository. **README.md is the feature reference** (features, commands, setup, server settings, data files, known limitations). This file covers the workflow and the code.

## Workflow rules (follow in every session)

1. **One branch per session or feature.** Name it `<type>/<short-kebab-topic>`, with type `feat`, `fix`, `refactor`, `docs` or `chore` (e.g. `feat/automod-per-server-level`, `fix/setup-reset-flag`). Create it from the latest `origin/main`. If the session continues a feature that already has a branch and PR, keep using them.
   - The owner explicitly allows creating and pushing such a branch even when the environment pre-assigned another branch name. If the push is refused anyway, use the assigned branch and say so in the PR description.
2. **Open a draft PR into `main`** right after the first push. Never push to `main` directly: every push to `main` publishes the Docker image and is what the Proxmox container runs after its next `update`, so changes reach it only through PRs, which the owner merges.
3. **Keep the docs in sync, in the same PR.** Any change to a feature, slash command, `/setup` option, env variable, data file or visible behaviour means updating README.md (Features, Commands, the feature's section, Server settings, Data files, Known limitations). If you fix a known limitation, remove it from the README. If the architecture or workflow changes, update this file too.
4. **Verify before pushing** (there's no test suite or linter): see below. Never commit `config/` (bot token and server data).

## Commands

```bash
npm install
npm start        # run the bot (needs config/.env with TOKEN; TEST_IDS is optional)
npm run test     # nodemon dev mode, ignores config/ (NOT a test suite)
npm run clean    # unregister all slash commands (global + TEST_IDS guilds)
docker build -t clumsybot . && docker run -v "$(pwd)/config:/app/config" clumsybot
```

## Verify a change (no Discord token needed)

```bash
for f in *.js cmd/*.js; do node --check "$f" || echo "SYNTAX ERROR: $f"; done
node -e "for (const f of require('fs').readdirSync('./cmd').filter((f) => f.endsWith('.js'))) console.log(require('./cmd/' + f).data.toJSON().name)"
for f in deploy/*.sh; do bash -n "$f" || echo "SYNTAX ERROR: $f"; done   # and shellcheck deploy/*.sh, if installed
```

The second command builds every slash command definition, which catches invalid builder values (names, choices, option limits). Behaviour can only be tested by running the bot on a `TEST_IDS` server; say in the PR what was and wasn't tested.

## Architecture

- **`index.js`**: entry point. On `ClientReady` it loads the stores, then registers commands: `test: true` ones in each `TEST_IDS` guild (optional; one awaited, caught PUT per guild, so an unreachable guild is logged and skipped), the rest globally, and starts the status (`easter_eggs.start_status`). Event handlers:
  - `InteractionCreate`: slash commands and components (see routing below)
  - `MessageCreate`: easter-egg chain count and reactions, AutoMod check, chain copy, "quoi"/"hein" easter eggs, reply to bot mentions
  - `VoiceStateUpdate`: creates temp channels when a member joins a creator channel; cleans up empty ones after 5 s
  - `GuildMemberAdd` / `GuildMemberRemove`: welcome/goodbye embeds in the system channel, default roles
- **`cmd/*.js`**: one slash command per file, auto-loaded. Exports `{ test, data: SlashCommandBuilder, execute({ client, interaction, options }) }`.
- **Stores**: each keeps an in-memory object. `load()` runs at startup; if the file is missing or isn't valid JSON, it's overwritten with `{}` (so a bad hand edit wipes it). `save()` writes the whole file synchronously; call it after every change.
  - `configuration.js` → `config/guilds_settings.json`: per-guild `welcome_message`, `default_roles`, `temp_chan_cat`, `temp_chan_create`, `temp_priv_create`, `temp_hide_create`, `auto_mod`, `auto_mod_channel`
  - `channels.js` → `config/temp_ids.json`: `{ voiceChannelId: { private, hidden } }`
  - `userscores.js` → `config/user.json`: `{ userId: { name, guilds: [guildName], score } }`, shared by all guilds
- **`automod.js`**: `check()` posts each message to `WEBHOOK_URL` through `webhook.js` and expects `{ status: ok|warning|danger, mean_lvl: none|low|medium|high|severe, response }`. `audit()` posts the alert embed and buttons in the guild's `auto_mod_channel`. `interaction()` handles the Ok/Delete/Kick/Ban buttons and updates scores. The `DEBUG` constant sets which statuses raise an alert.
- **`webhook.js`**: `sendWebhook(url, data, options)` sends JSON with `Authorization: Bearer <JWT>` (HS256, secret = `TOKEN` with non-alphanumeric characters removed, `iss: 'ClumsyBot'`, `aud: url`, 1 h expiry). It never throws and returns `{ success, status, data, … }`. `verifyWebhookToken` and `webhookHandler` are unused.
- **`eastereggs.js`**: `chain()` tracks, per channel and in memory, different people sending the same text in a row and returns `true` for the one that completes a chain; `index.js` calls it before the AutoMod `await` so messages count in arrival order, then `join_chain()` copies the message unless AutoMod flagged it. `react()` adds the random 👀 and April 1st 🐟 reactions. `start_status()` sets *Watching you…*, re-checks it every minute and sets it again on `ShardReady` (a new gateway session starts without a status). Dates come from `local_time()`, which uses `TIMEZONE` (default `Europe/Paris`) through `Intl`. Don't use `Date#getHours()` or similar: the Docker image runs in UTC.
- **`clean.js`**: `npm run clean`.
- **`deploy/`**: production install in a Proxmox LXC container (any Debian/Ubuntu with systemd), without Docker. `install.sh` (root, safe to re-run) installs Node.js `NODE_MAJOR` from NodeSource, makes `/opt/clumsybot` a git checkout of `main`, links `/usr/local/bin/update` to `deploy/update.sh` and runs it. `update.sh` creates the `clumsybot` system user if needed and `chown`s `config/` to it (first, so it also happens when GitHub is unreachable), fetches the checked-out branch (`update <branch>` switches), checks it out with `--force` when the commit changed, runs `npm install --omit=dev` when `package.json` or the Node.js version changed (stamp in `node_modules/.clumsybot-stamp`), copies changed `deploy/*.service`/`*.timer` to `/etc/systemd/system`, then restarts the bot if anything changed, unless it was stopped on purpose (`ActiveState` inactive: a crashed or restarting bot is restarted, a stopped one is left alone). `clumsybot.service` runs the bot as `User=clumsybot` with `NoNewPrivileges`, and runs `update --pre-start` as root (`-+` prefix: sync only, failure ignored) before every start, so a restart or a reboot also updates; it doesn't start without `config/.env`, and its growing restart delay (`RestartSteps`, systemd 254+) keeps a crash loop under Discord's 1000 logins a day. `clumsybot-update.timer` (off by default) runs `update` every 5 minutes.
- **CI**: `.github/workflows/docker-image.yml` builds and pushes `$DOCKER_USER/clumsy_bot` to Docker Hub on every push to `main`.

## Gotchas

- `options` in `execute` is `interaction.options._hoistedOptions`, an array. Most commands read it by index (`options[0]`), not by name.
- `/create` and `/delete` are also called from `VoiceStateUpdate` **without an interaction**: `create` gets `options = [{ value: 'normal' | 'priv' | 'hide', guild, user }]` and `delete` only `{ client }`. Keep that path working.
- Component routing in `index.js`: buttons and menus on a slash command's reply go back to that command's `execute` (found through `interaction.message.interaction.commandName`). Components on messages sent with `channel.send` are routed by `customId` prefix (only `automod_…` today); a new prefix needs a new `case`. Custom IDs are split on `_`, so a field can't contain `_`.
- `client.CacheInteractions` is in memory and holds `/play` games and pending `/setup` role pickers, which are lost on restart. AutoMod buttons keep their state in the custom ID and embed, so they survive restarts.
- AutoMod reads its alert embed's fields **by index** (0 Channel, 1 Author, 2 Score, 3 Message, 4 Status, 5 Severity, 6 Analysis, 7 Action). Keep that order if you change `embed_builder`.
- `guilds_settings.get(id)` returns `null` for a guild that never ran `/setup`; check before reading fields.
- The temp-channel cleanup (the `/delete` logic) is global: it deletes every empty temp channel in every guild.
- Never run awaited Discord calls in `forEach(async ...)` in startup code: `forEach` doesn't await, so a rejection escapes the surrounding `try/catch` and crashes the bot. In Docker (`--restart unless-stopped`) that becomes a restart loop that burns Discord's 1,000 daily gateway logins and keeps the bot offline for the rest of the day. Use `for...of` with a `try/catch` inside.
- The bot requests all gateway intents (`intents: 3276799`), including the privileged ones (Server Members, Presence, Message Content).
- When the bot repeats text written by members (like `join_chain`), send it with `allowedMentions: { parse: [] }`. Otherwise members can make it ping `@everyone` or roles they can't ping themselves.
- `deploy/update.sh` replaces itself while it runs: keep all its code inside `main()`. It also runs before every bot start, so keep it fast, put a `timeout` on network steps, and never call `systemctl` in `--pre-start` mode (it runs inside the bot's start job).
- The bot runs as `clumsybot` and can only write to `config/`: keep every file it writes there. Code and `node_modules` are root-owned (git and `npm install` run as root).
- Don't make `update` start a stopped bot: a stopped bot means someone stopped it (move, rollback), and a second running copy answers everything twice.
- The unit files are copied, not linked: a change to `deploy/*.service` or `*.timer` reaches the server on its next `update`, not on a plain restart. They hard-code `/opt/clumsybot` and `/usr/local/bin/update`.
- Code style differs by file: `index.js`, `automod.js`, `webhook.js` and `eastereggs.js` use 2-space indents (Prettier-like); `cmd/*`, the stores and `clean.js` use 4 spaces; `deploy/*.sh` use 2. Match the file you edit. No formatter config is committed.
