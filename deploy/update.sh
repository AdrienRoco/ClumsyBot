#!/usr/bin/env bash
# The `update` command (deploy/install.sh links it to /usr/local/bin/update).
#   update              get the latest code of the current branch, restart the bot if anything changed
#   update <branch>     switch to another branch (e.g. to try a pull request), `update main` to go back
#   update --pre-start  same without the restart: clumsybot.service runs it before every start
# All the code is in main(), so bash has read it all before git replaces this file.

main() {
  set -euo pipefail
  shopt -s nullglob
  local pre_start=false target=''
  case "${1:-}" in
    '') ;;
    --pre-start) pre_start=true ;;
    -*)
      echo 'Usage: update [branch]' >&2
      exit 2
      ;;
    *) target=$1 ;;
  esac

  local dir
  dir=$(dirname "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")")
  cd "$dir"
  export HOME="${HOME:-/root}"

  # One update at a time (lock on the install folder)
  exec 9<"$dir"
  if ! flock -n 9; then
    if $pre_start; then exit 0; fi # The running update restarts the bot when it's done
    echo 'An update is already running.' >&2
    exit 1
  fi

  # Code. No background git maintenance: it would keep the lock
  local git=(git -c gc.auto=0 -c maintenance.auto=false)
  local current branch old new changed=false
  current=$("${git[@]}" symbolic-ref --short -q HEAD || true)
  branch=${target:-${current:-main}}
  old=$("${git[@]}" rev-parse HEAD)
  if ! timeout 60 "${git[@]}" fetch --quiet origin "$branch"; then
    echo "✗ Couldn't get branch $branch from GitHub." >&2
    exit 1
  fi
  new=$("${git[@]}" rev-parse "origin/$branch")
  if [ "$old" != "$new" ] || [ "$current" != "$branch" ]; then
    echo "Updating ClumsyBot to $branch: ${old:0:7} -> ${new:0:7}"
    "${git[@]}" --no-pager log --format='  %h %s' "$old..$new" | head -n 15 || true
    "${git[@]}" checkout --quiet --force -B "$branch" "origin/$branch"
    changed=true
  fi

  # Dependencies, when package.json or the Node.js version changed
  local stamp=node_modules/.clumsybot-stamp want
  want="$(node --version) $(sha256sum package.json | cut -d ' ' -f 1)"
  if [ "$(cat "$stamp" 2>/dev/null)" != "$want" ]; then
    echo 'Installing dependencies'
    if ! timeout 600 npm install --omit=dev --no-audit --no-fund --no-update-notifier --loglevel=error; then
      echo '✗ Installing the dependencies failed. Run update again later.' >&2
      exit 1
    fi
    echo "$want" >"$stamp"
    changed=true
  fi

  if $pre_start; then exit 0; fi

  # Service files
  local unit units_changed=false
  for unit in deploy/*.service deploy/*.timer; do
    if ! cmp -s "$unit" "/etc/systemd/system/${unit##*/}"; then
      install -m 644 "$unit" /etc/systemd/system/
      units_changed=true
    fi
  done
  if $units_changed; then
    systemctl daemon-reload
    changed=true
  fi
  exec 9<&- # Unlock: the restart runs `update --pre-start`

  local version
  version=$("${git[@]}" log -1 --format='%h %s (%cr)')
  if [ ! -f config/.env ]; then
    echo "Code ready: $version. The bot can't start yet: config/.env is missing."
    exit 0
  fi
  if ! $changed; then
    echo "Already up to date: $version"
    systemctl is-active --quiet clumsybot || echo 'The bot is stopped. Start it with: systemctl start clumsybot'
    exit 0
  fi
  echo 'Restarting the bot'
  systemctl restart clumsybot
  sleep 8
  if systemctl is-active --quiet clumsybot; then
    echo "✓ ClumsyBot is running: $version"
  else
    journalctl -u clumsybot -n 20 --no-pager -o cat || true
    echo '✗ ClumsyBot is not running. Logs: journalctl -u clumsybot -e' >&2
    exit 1
  fi
}

main "$@"; exit
