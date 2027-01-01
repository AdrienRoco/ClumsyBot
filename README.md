# ClumsyBot

A Discord bot for friendly servers: temporary voice channels, AI-assisted moderation, mini-games and a few French jokes.

Built with [discord.js](https://discord.js.org) v14 on Node.js. Run it with `npm start`, in a [Proxmox LXC container](#proxmox-lxc-container) or with Docker.

> **Contributing (people and Claude Code):** one branch per feature, a draft PR into `main`, and update this README whenever a feature changes. See [Development workflow](#development-workflow) and [CLAUDE.md](CLAUDE.md).

**Contents:** [Features](#features) · [Commands](#commands) · [Feature details](#feature-details) · [Setup](#setup) · [Server settings](#server-settings) · [Data files](#data-files) · [Project structure](#project-structure) · [Deployment](#deployment) · [Development workflow](#development-workflow) · [Known limitations](#known-limitations)

## Features

| Feature | What it does |
|---|---|
| **Temporary voice channels** | Join a "creator" channel and get your own voice channel: normal, private or hidden. It's deleted once it's empty. |
| **AutoMod** | Every message is checked by an external AI webhook. Flagged ones are posted in a mod channel with Ok / Delete / Kick / Ban buttons. |
| **Welcome & goodbye** | Embeds in the server's system channel when someone joins or leaves. |
| **Default roles** | Roles given automatically to new members. |
| **Mini-games** | Shifumi (rock-paper-scissors) and tic-tac-toe, against the bot or another member. |
| **Random pictures** | A random meme, dog, cat or rat picture. |
| **Nuke** | Bulk-delete recent messages. |
| **Easter eggs** | Replies "feur" to "quoi" and "deux" to "hein", joins message chains, adds rare 👀 reactions and 🐟 ones on April 1st, and changes its status with the time and season. |

## Commands

All commands work in servers only (not in DMs). "Who" is the default permission; server admins can change it in *Server Settings → Integrations*.

| Command | Who | What it does |
|---|---|---|
| `/setup [options…]` | Administrator | Configure the bot for this server. No options = show the current settings. See [Server settings](#server-settings). |
| `/create type:<normal\|private\|hidden> [limit:1-99]` | Everyone | Create a temporary voice channel (optional user limit) and move you into it. |
| `/invite user_or_role:<@user\|@role> ping:<True\|False>` | Everyone | Let a user or role see, join and chat in your private/hidden channel. Run it in that channel's text chat. |
| `/delete` | Administrator | Delete every empty temporary channel now. |
| `/nuke [number:1-100]` | Manage Messages | Delete the last *number* messages in the channel (default 100). Messages older than 14 days are skipped. |
| `/play game:<shifumi\|tic-tac-toe> [user:@user]` | Everyone | Play against the bot, or challenge a member. |
| `/random type:<meme\|dog\|cat\|rat>` | Everyone | Post a random picture. |

## Feature details

### Temporary voice channels

Set up a category and up to three "creator" voice channels with [`/setup`](#server-settings). Joining a creator channel (or using `/create`) makes a new channel and moves you into it:

| Type | Channel name | Access |
|---|---|---|
| Normal | `💢<you>'s💢` | Same as the category |
| Private | `🔒<you>'s🔒` | Everyone sees it; only you and people you `/invite` can join and chat |
| Hidden | `⛔<you>'s⛔` | Only you and people you `/invite` can see it |

- The bot posts a welcome message in the channel's text chat (private/hidden owners also get a quick ping).
- `/create` also accepts a user limit. You're moved in if you're already in a voice channel.
- Temp channels are age-restricted (NSFW). Regular members can't create invite links to private/hidden ones.
- `/invite` gives a user or role *View Channel*, *Connect* and *Send Messages* on the channel.
- **Auto-cleanup:** when someone leaves a temp channel and it's empty, the bot waits 5 seconds, then deletes every empty temp channel. `/delete` does the same on demand.
- Temp channels are tracked in `config/temp_ids.json`, so they're still cleaned up after a restart.

### AutoMod

1. Turn it on with `/setup auto_mod:True auto_mod_channel:#mod-alerts` (both are needed).
2. Every message from a non-bot member is sent to an external [n8n](https://n8n.io) webhook (`https://n8n.stayclumsy.com/webhook/discord-moderation`), which answers:
   ```json
   { "status": "ok | warning | danger", "mean_lvl": "none | low | medium | high | severe", "response": "short explanation" }
   ```
3. For `warning` and `danger`, an alert is posted in the AutoMod channel: channel, author, the author's score, message, status, severity and the AI's analysis, plus these buttons:

| Button | Who can click | Effect | Score added |
|---|---|---|---|
| **Ok** | Manage Messages | Closes the alert | 0 |
| **Delete** | Manage Messages | Deletes the message and DMs the author | severity |
| **Kick** | Manage Messages + Kick Members | Deletes, DMs, kicks | severity + 1 |
| **Ban** | Manage Messages + Ban Members | Deletes, DMs, bans | severity + 2 |

Severity points: none/low = 1, medium = 2, high = 3, severe = 4.

- The alert is updated with the action taken and who took it. Buttons keep working after a restart.
- Scores are per user across all servers, stored in `config/user.json`.
- Which statuses raise an alert is set by the `DEBUG` constant in `automod.js`: `'ok'` (all), `'warning'` (warning + danger, the default) or `'danger'` (danger only).
- Requests carry `Authorization: Bearer <JWT>`: HS256, signed with the bot token minus its non-alphanumeric characters, issuer `ClumsyBot`, audience = the webhook URL, valid 1 hour. Timeout is 10 seconds; if the webhook fails, the message is simply not checked.
- **Privacy:** with AutoMod on, the text, author ID and username, server ID and name, channel ID and name, and time of **every** message are sent to the webhook.

### Welcome, goodbye and default roles

- New members get a green "Welcome" embed and leaving members a red "Goodbye" embed, in the server's **System Messages channel** (set in Discord's server settings). On by default; `/setup welcome_message:False` turns both off.
- **Default roles:** `/setup default_roles:Add roles` opens Discord's role picker, which lists every role and has a search box. Pick up to 25 roles at a time; run it again to add more. `@everyone` and bot roles are skipped. Every new member who isn't a bot gets these roles. `Clear roles` empties the list.
- The bot only gives roles that are below its own role (the one Discord creates when you invite it).

### Mini-games

- **Shifumi** (rock-paper-scissors): pick 👊 ✋ or ✌️. A tie means you play again.
- **Tic-tac-toe**: a 3×3 button grid. Who starts is random. The winning line turns green.
- Without `user` (or with a bot or yourself), you play against ClumsyBot. Its tic-tac-toe AI goes for wins and blocks yours.
- With `user`, that member is pinged and must accept (**Yes** / **Nope**). In shifumi both pick secretly; in tic-tac-toe turns are enforced.
- Games live in memory: restarting the bot ends them ("This game has expired.").

### Random pictures

`/random` posts a random picture:

| Type | Source |
|---|---|
| meme | Image posts from r/meme and r/cursedcomments |
| dog | [dog.ceo](https://dog.ceo/dog-api/) |
| cat | [TheCatAPI](https://thecatapi.com/) |
| rat | Image posts from r/rats and r/PetRats |

- Images are shown in an embed with a link to the source; GIFs are posted as links.
- Reddit blocks the bot's direct requests, so Reddit posts come through [meme-api.com](https://github.com/D3vd/Meme_Api), which only returns image posts (no videos or galleries). No API key is needed for any source.
- NSFW posts are skipped, except in age-restricted channels.
- If no picture can be fetched (source down or too slow, 10 s timeout), the bot replies with an error message.

### Easter eggs and mentions

- A message ending in **"quoi"** gets the reply **"feur"**; ending in **"hein"**, **"deux"**. Case, spaces, punctuation and repeated letters are ignored, so `Pourquoi ?!` and `QUOIIII` both count.
- **Chains:** when 3 different people send the same message in a row in a channel, the bot sends it too, once per chain. Case and extra spaces are ignored, and a message without text (image, sticker) breaks the chain. The copy pings no one, even if the message has mentions or `@everyone`. Messages flagged by AutoMod aren't copied. Chains are kept in memory, so a restart forgets them.
- **👀:** 1 message in 500 gets a 👀 reaction.
- **April 1st:** 1 message in 10 quietly gets a 🐟 reaction (*poisson d'avril*).
- **Status:** *Watching you😴* from midnight to 9 AM. The rest of the day it's *Watching you🎃* in October, *Watching you🎄* in December and *Watching you👀* otherwise. The bot checks it every minute.
- Times and dates follow the `TIMEZONE` variable (default: Paris time). The chances and the chain length are constants at the top of `eastereggs.js`.
- A message that's only a mention of the bot gets "What the f*** do you want???". A mention followed by text gets "Use / to see every commands".

## Setup

**Requirements:** Node.js 18 or newer (needed by discord.js 14.21), or Docker.

### 1. Create the Discord bot

1. Create an application at <https://discord.com/developers/applications>, open **Bot**, and copy the token.
2. On the same page, turn on the three **Privileged Gateway Intents**: Presence, Server Members and Message Content. The bot asks for every intent and can't connect without them.
3. Invite it with the `bot` and `applications.commands` scopes. Simplest is Administrator:
   `https://discord.com/oauth2/authorize?client_id=<APPLICATION_ID>&scope=bot+applications.commands&permissions=8`

   Without Administrator, it needs: Manage Channels, Manage Roles, Manage Messages, Move Members, Kick Members, Ban Members, Create Invite, View Channels, Connect, Send Messages, Embed Links, Add Reactions and Read Message History.
4. In *Server Settings → Roles*, put the bot's role above every role it should give, and above the members it should be able to kick or ban.

### 2. Configure

Create `config/.env`:

```bash
# Bot token
TOKEN=
# Optional: IDs of the servers that get the test commands, comma-separated
# TEST_IDS=123456789101112131,131211101987654321
# Optional: timezone of the easter eggs (status, April 1st). Default: Europe/Paris
# TIMEZONE=Europe/Paris
```

| Variable | Required | Meaning |
|---|---|---|
| `TOKEN` | Yes | The bot token. Also the secret that signs AutoMod webhook requests. |
| `TEST_IDS` | No | Servers where commands marked `test: true` are registered. Unset or empty: no test servers. A server the bot can't reach (it left, or the ID is wrong) is logged at startup and skipped. |
| `TIMEZONE` | No | [Timezone name](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones) used by the easter eggs (night status, October, December, April 1st), e.g. `America/Montreal`. Default: `Europe/Paris`. An unknown name logs an error and falls back to the default. |

### 3. Run

```bash
npm install
npm start          # run the bot
npm run test       # dev mode: restarts on file changes (nodemon, ignores config/). Not a test suite.
npm run clean      # unregister every slash command (global + TEST_IDS servers)
```

Slash commands are registered again on every start.

With Docker:

```bash
docker build -t clumsybot .
docker run -d --name clumsybot --restart unless-stopped -v "$(pwd)/config:/app/config" clumsybot
```

`config/` is a volume: it holds `.env` and all saved data.

For a Proxmox LXC container (one-line install, one-word update), see [Deployment](#proxmox-lxc-container).

### 4. Set up each server

Run `/setup` once in each server, even with no options: it creates the server's settings, and temp-channel auto-cleanup only runs in servers that have them. Then, for example:

```text
/setup temp_chan_cat:<category> temp_chan_create:<voice channel> temp_priv_create:<voice channel> temp_hide_create:<voice channel>
/setup auto_mod:True auto_mod_channel:<text channel>
/setup default_roles:Add roles
```

## Server settings

`/setup` options (Administrator only). Each reply shows the resulting settings.

| Option | Value | Effect |
|---|---|---|
| `welcome_message` | True/False | Welcome and goodbye embeds (default: on) |
| `default_roles` | Add roles / Clear roles | Add: pick roles to give new members (up to 25 at a time). Clear: empty the list |
| `temp_chan_cat` | Category | Where temp channels are created (unset: top of the server) |
| `temp_chan_create` | Voice channel | Join it to get a normal temp channel |
| `temp_priv_create` | Voice channel | Join it to get a private temp channel |
| `temp_hide_create` | Voice channel | Join it to get a hidden temp channel |
| `reset_temp_chan` | True/False | Clear the four temp-channel settings above (False resets too) |
| `auto_mod` | True/False | Turn AutoMod on or off. Off also clears the AutoMod channel |
| `auto_mod_channel` | Text channel | Where AutoMod alerts are posted |

## Data files

Everything the bot saves is in `config/`, which is git-ignored. The JSON files are created as `{}` on first start, but the `config/` folder itself must exist.

| File | Content |
|---|---|
| `config/.env` | `TOKEN` and the optional `TEST_IDS` and `TIMEZONE` |
| `config/guilds_settings.json` | Each server's `/setup` settings |
| `config/temp_ids.json` | Existing temp channels: `{ channelId: { private, hidden } }` |
| `config/user.json` | AutoMod scores: `{ userId: { name, guilds: [serverName], score } }` |

## Project structure

```text
index.js             Entry point: client, command registration, event handlers
configuration.js     Server settings store   -> config/guilds_settings.json
channels.js          Temp channel store       -> config/temp_ids.json
userscores.js        AutoMod score store      -> config/user.json
automod.js           AutoMod: webhook check, alert embed, moderator buttons
webhook.js           JWT-signed webhook request helper
eastereggs.js        Easter eggs: message chains, 👀 and 🐟 reactions, status
clean.js             npm run clean: unregister all slash commands
cmd/                 One slash command per file, loaded automatically
  create_channels.js   /create
  delete_channels.js   /delete
  guild_setup.js       /setup
  invite.js            /invite
  nuke.js              /nuke
  play.js              /play (shifumi, tic-tac-toe)
  random.js            /random
deploy/              Proxmox LXC / Debian install, see Deployment
  install.sh           One-time install: Node.js, code in /opt/clumsybot, service, `update` command
  update.sh            The `update` command, also run before every bot start
  clumsybot.service    systemd service of the bot
  clumsybot-update.*   Optional timer: update every 5 minutes
Dockerfile           node:latest image, config/ as a volume
.github/workflows/docker-image.yml   Builds and publishes the Docker image
```

### Adding a command

Create `cmd/<name>.js`. It's registered on the next start.

```js
const DiscordJS = require('discord.js');

module.exports = {
    test: true, // true: only registered in TEST_IDS servers; set to false to release
    data: new DiscordJS.SlashCommandBuilder()
        .setName('hello')
        .setDescription('Say hi')
        .setDMPermission(false),
    async execute({client, interaction, options}) {
        await interaction.reply({content: 'Hi!'});
    }
}
```

Buttons and menus on the command's reply are sent back to the same `execute`. For buttons on a message sent with `channel.send`, start the `customId` with a prefix and add a `case` for it in `index.js` (like `automod_`).

## Deployment

Merging into `main` is a release. Production runs it in a Proxmox LXC container or from the Docker image.

### Proxmox LXC container

The container runs the code straight from GitHub: no Docker, no image registry.

**Install (once)**

1. In Proxmox, create a container (**Create CT**) from the `debian-13-standard` template (download it in *local → CT Templates → Templates*). Keep it unprivileged; 1 core, 1 GB of RAM, a 4 GB disk and DHCP networking are plenty. In the container's **Options**, set **Start at boot** to Yes.
   - **High availability (Proxmox cluster):** put the disk on shared storage (e.g. Ceph RBD), not `local-lvm`, then add the container in *Datacenter → HA*. If its node fails, Proxmox starts it on another node. Proxmox runs only one copy at a time, so the bot never answers twice.
2. Start it, open its **Console**, log in as root and run:
   ```bash
   bash -c "$(wget -qO- https://raw.githubusercontent.com/AdrienRoco/ClumsyBot/main/deploy/install.sh)"
   ```
   It installs Node.js 26 and git, puts the bot in `/opt/clumsybot`, and adds the `clumsybot` service and the `update` command. Running it again is safe.
3. Add the config in `/opt/clumsybot/config/`:
   - **Moving from Docker (e.g. Unraid):** stop the old container and turn off its autostart first, or both bots answer everything twice. Then copy its config folder (the host folder mapped to `/app/config`). On Unraid, SSH must be on (*Settings → Management Access*):
     ```bash
     scp -r root@<unraid-ip>:/mnt/user/appdata/<folder>/. /opt/clumsybot/config/
     ```
   - **New bot:** create `/opt/clumsybot/config/.env` as in [Configure](#2-configure).
4. Start the bot: `systemctl start clumsybot`, then check it with `systemctl status clumsybot`.

**Update after a merge into `main`** (any of these):

| How | What happens |
|---|---|
| Type `update` in the container's console | Gets the new commits and restarts the bot if anything changed. A bot stopped with `systemctl stop` stays stopped |
| Click **Reboot** on the container | The bot gets the latest code every time it starts |
| Run `systemctl enable --now clumsybot-update.timer` once | Automatic: checks GitHub every 5 minutes. `systemctl disable --now clumsybot-update.timer` turns it off |

**Good to know**

- Logs: `journalctl -u clumsybot -f`. The service doesn't start while `config/.env` is missing.
- Dependencies are reinstalled only when `package.json` or the Node.js version changes.
- `update <branch>` switches the bot to another branch, e.g. to try a pull request; `update main` switches back.
- Code edited by hand in `/opt/clumsybot` is overwritten by the next update. The files in `config/` are never changed, but before every start `config/` is handed to the `clumsybot` user, because the bot runs as that user, not as root.
- `update` (and the timer) never start a bot that was stopped with `systemctl stop`, so stopping it is safe while you move it or roll back. A crashed bot is restarted.
- If the bot keeps crashing, systemd waits longer and longer between restarts, up to 10 minutes: Discord resets the token after 1000 logins in 24 hours.
- To try the installer from a branch before merging it: `CLUMSYBOT_BRANCH=<branch> bash -c "$(wget -qO- https://raw.githubusercontent.com/AdrienRoco/ClumsyBot/<branch>/deploy/install.sh)"`.

### Docker image

On every push to `main`, GitHub Actions builds the Docker image and pushes it to Docker Hub as `<DOCKER_USER>/clumsy_bot` (repository secrets `DOCKER_USER` and `DOCKER_PASSWORD`). Run it as in [Run](#3-run).

## Development workflow

These rules apply to every change, whether a person or a Claude Code session makes it.

| Branch | Purpose |
|---|---|
| `main` | Production. Every push publishes the Docker image, and the Proxmox container runs it after its next `update`. Never push to it directly: changes reach it through pull requests, which the owner merges. |
| `<type>/<topic>` | One per feature or session, from the latest `main`. Types: `feat`, `fix`, `refactor`, `docs`, `chore`. For example `feat/automod-per-server-level`, `fix/setup-reset-flag`. |

1. Create a branch for the feature or session. Continuing a feature? Keep its branch and PR.
2. Push early and open a **draft pull request** into `main`. Mark it ready for review when it's done.
3. If you add, change or remove a feature, command, option, setting, env variable or data file, update this README in the same PR (and [CLAUDE.md](CLAUDE.md) if the code structure or workflow changed).
4. There are no automated tests. Check syntax with `node --check`, and try new commands on a `TEST_IDS` server with `test: true` first.
5. Never commit `config/` (bot token and data).

Claude Code loads [CLAUDE.md](CLAUDE.md) automatically. It repeats these rules and adds code notes and pitfalls.

## Known limitations

- `/setup reset_temp_chan:False` still resets the temp-channel settings.
- Temp-channel auto-cleanup only runs in servers that ran `/setup` at least once.
- The AutoMod webhook URL and alert level (`DEBUG`) are hard-coded in `automod.js`, the same for every server.
- Running games are lost when the bot restarts.
- Easter eggs can't be turned off per server.
- The easter eggs use one timezone (`TIMEZONE`) for every server.
- `/random rat` often repeats the same pictures: meme-api.com only finds a few image posts in r/rats and r/PetRats at a time.
