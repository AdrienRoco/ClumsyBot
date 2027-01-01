#!/usr/bin/env bash
# Installs ClumsyBot on Debian or Ubuntu, made for a Proxmox LXC container. As root:
#   bash -c "$(wget -qO- https://raw.githubusercontent.com/AdrienRoco/ClumsyBot/main/deploy/install.sh)"
# Running it again is safe: it repairs the install and updates the bot.
# To try a branch before it's merged: CLUMSYBOT_BRANCH=<branch> bash -c "$(wget -qO- <that branch's install.sh>)"
set -euo pipefail

REPO=${CLUMSYBOT_REPO:-https://github.com/AdrienRoco/ClumsyBot.git}
BRANCH=${CLUMSYBOT_BRANCH:-main}
DIR=/opt/clumsybot
NODE_MAJOR=26 # Node.js LTS line, from NodeSource. Change it and run this again to switch.

if [ "$(id -u)" -ne 0 ]; then
  echo 'Run this as root.' >&2
  exit 1
fi
export DEBIAN_FRONTEND=noninteractive

echo '==> System packages'
apt-get update -qq
apt-get install -y -qq ca-certificates curl git >/dev/null

if [[ "$(node --version 2>/dev/null)" != "v$NODE_MAJOR."* ]]; then
  echo "==> Node.js $NODE_MAJOR"
  install -d -m 755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key -o /etc/apt/keyrings/nodesource.asc
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.asc] https://deb.nodesource.com/node_$NODE_MAJOR.x nodistro main" >/etc/apt/sources.list.d/nodesource.list
  apt-get update -qq --error-on=any # Otherwise a NodeSource failure is a warning and apt installs Debian's older Node.js
  apt-get install -y -qq nodejs >/dev/null
  if [[ "$(node --version)" != "v$NODE_MAJOR."* ]]; then
    echo "Couldn't install Node.js $NODE_MAJOR (got $(node --version))." >&2
    exit 1
  fi
fi
echo "Node.js $(node --version)"

echo "==> ClumsyBot in $DIR"
if [ ! -d "$DIR/.git" ]; then
  # init + fetch rather than clone: works even if $DIR already holds config/
  git init --quiet "$DIR"
  git -C "$DIR" remote add origin "$REPO"
  git -C "$DIR" fetch --quiet origin "$BRANCH"
  git -C "$DIR" checkout --quiet --force -B "$BRANCH" "origin/$BRANCH"
fi
mkdir -p "$DIR/config"
ln -sf "$DIR/deploy/update.sh" /usr/local/bin/update
/usr/local/bin/update # Dependencies, service files and (if configured) a restart
systemctl enable --now --quiet clumsybot # Starts only once config/.env exists

echo
if [ -f "$DIR/config/.env" ]; then
  echo '✓ ClumsyBot is installed and started. Check it with: systemctl status clumsybot'
else
  cat <<EOF
✓ ClumsyBot is installed. Next:
  1. Put the config in $DIR/config/: a .env file (see the README),
     or the config folder of your old install.
  2. Start the bot: systemctl start clumsybot
EOF
fi
cat <<'EOF'

Update: type "update" (or reboot this container)
Logs:   journalctl -u clumsybot -f
EOF
