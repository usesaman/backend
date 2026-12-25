#!/usr/bin/env bash
# Moves an installation of "work" to Saman. Run it once.
#
#   Docker Compose (in the folder that holds docker-compose.yml and .env):
#     bash migrate.sh
#   Installed without Docker (Linux: with sudo; macOS: as your normal user):
#     sudo bash migrate.sh
#
# Options: --version X.Y.Z   the Saman release to move to (default: the newest)
#          --dry-run         only say what would happen
#
# What it does: renames WORK_* settings to SAMAN_* (values stay as they are), copies the database
# `work` to `saman`, and installs Saman. The old database, configuration and folders are kept, so you
# can go back; delete them yourself once you are sure.
set -euo pipefail

RELEASES="https://api.github.com/repos/usesaman/backend/releases/latest"
REGISTRY="${SAMAN_REGISTRY:-ghcr.io/usesaman}"
FIRST=0.6.0 # the first release under the name Saman
VERSION="" DRY=0

while [ $# -gt 0 ]; do
  case "$1" in
    --version) VERSION=${2:?--version needs a value}; VERSION=${VERSION#v}; shift ;;
    --dry-run) DRY=1 ;;
    -h | --help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { echo "error: $*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

if [ -z "$VERSION" ]; then
  have curl || die "curl is required"
  VERSION=$(curl -fsSL "$RELEASES" | sed -n 's/.*"tag_name": *"v\{0,1\}\([^"]*\)".*/\1/p' | head -1)
  [ -n "$VERSION" ] || die "could not find the newest release; pass --version"
fi
[ "$(printf '%s\n%s\n' "$FIRST" "$VERSION" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$FIRST" ] ||
  die "$VERSION is not a Saman release yet (Saman starts at $FIRST). Nothing was changed."

# The files of exactly that release, not of whatever main holds today.
RAW="${SAMAN_RAW:-https://raw.githubusercontent.com/usesaman/backend/v$VERSION}"

# Runs when the script ends early: puts the old installation back into service.
UNDO=""
tmp=""
finish() {
  status=$?
  if [ "$status" -ne 0 ] && [ -n "$UNDO" ]; then
    echo "The migration did not finish. Bringing work back..." >&2
    "$UNDO" || echo "Could not restart work by itself: see migrate/README.md, 'Going back'." >&2
  fi
  [ -z "$tmp" ] || rm -rf "${tmp:?}"
}
trap finish EXIT
# A database left by an earlier attempt is set aside under another name, never dropped.
aside="saman_set_aside_$(date +%Y%m%d%H%M%S)"

# Writes a copy of an env file with the new names. Values are never touched.
rename_settings() { sed -E 's/^([[:space:]]*(export[[:space:]]+)?)WORK_/\1SAMAN_/' "$1"; }
value_of() { sed -n "s/^$2=//p" "$1" | tail -1 | tr -d '\r' | sed -E "s/^\"(.*)\"$/\1/; s/^'(.*)'$/\1/"; }
set_value() { # file name value
  grep -v "^$2=" "$1" >"$1.tmp" || true
  printf '%s=%s\n' "$2" "$3" >>"$1.tmp"
  cat "$1.tmp" >"$1"
  rm -f "$1.tmp"
}

if [ -f docker-compose.yml ] && [ -f .env ] && grep -q '^SAMAN_BACKEND_IMAGE=' .env; then
  echo "This installation was moved to Saman already. Nothing to do."
  exit 0
fi

# ---------------------------------------------------------------- Docker Compose
if [ -f docker-compose.yml ] && [ -f .env ] && grep -qE 'WORK_(BACKEND|FRONTEND)_IMAGE' .env; then
  have docker || die "docker is required"
  say "Moving this Compose installation to Saman $VERSION"
  # The project name decides which volumes are used: it must stay the same.
  user=$(value_of .env POSTGRES_USER)
  db=$(value_of .env POSTGRES_DB)
  [ -n "$user" ] && [ -n "$db" ] || die ".env has no POSTGRES_USER / POSTGRES_DB"
  docker compose config -q || die "the current setup does not pass 'docker compose config'"
  if [ "$DRY" = 1 ]; then
    echo "Would: download the new docker-compose.yml, rename WORK_* in .env, copy the database '$db' and start Saman."
    exit 0
  fi

  tmp=$(mktemp -d)
  new=$tmp
  say "Downloading Saman $VERSION"
  curl -fsSL "$RAW/deploy/docker-compose.yml" -o "$new/docker-compose.yml"
  docker pull -q "$REGISTRY/backend:$VERSION" >/dev/null || die "cannot pull the Saman backend image. Nothing was changed."
  docker pull -q "$REGISTRY/frontend:$VERSION" >/dev/null || die "cannot pull the Saman frontend image. Nothing was changed."

  keep="before-saman-$(date +%Y%m%d-%H%M%S)"
  mkdir "$keep"
  cp docker-compose.yml .env "$keep/"
  chmod 700 "$keep"

  undo_compose() {
    cp "$keep/docker-compose.yml" "$keep/.env" . && docker compose up -d
  }
  UNDO=undo_compose
  say "Stopping the app and saving the database"
  docker compose stop frontend backend
  docker compose up -d --wait db
  docker compose exec -T db pg_dump -U "$user" -Fc "$db" >"$keep/database.dump"
  [ -s "$keep/database.dump" ] || die "the database dump is empty; your old setup is unchanged, start it with 'docker compose up -d'"

  newuser=$user newdb=$db
  if [ "$user" = work ] || [ "$db" = work ]; then
    [ "$user" = work ] && newuser=saman
    [ "$db" = work ] && newdb=saman
    say "Copying the database '$db' to '$newdb'"
    psql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$user" -d postgres -qtA "$@"; }
    if [ "$newuser" != "$user" ] && [ -z "$(psql -c "SELECT 1 FROM pg_roles WHERE rolname='$newuser'")" ]; then
      # The password goes through stdin, not the command line.
      pass=$(value_of .env POSTGRES_PASSWORD)
      printf "CREATE ROLE %s LOGIN SUPERUSER PASSWORD '%s';\n" "$newuser" "${pass//\'/\'\'}" | psql
    fi
    if [ "$newdb" != "$db" ]; then
      if [ -n "$(psql -c "SELECT 1 FROM pg_database WHERE datname='$newdb'")" ]; then
        echo "A database '$newdb' is left from an earlier attempt: it is renamed to '$aside'."
        psql -c "ALTER DATABASE $newdb RENAME TO $aside"
      fi
      psql -c "CREATE DATABASE $newdb OWNER $newuser"
      docker compose exec -T db pg_restore --exit-on-error --no-owner --role="$newuser" -U "$user" -d "$newdb" <"$keep/database.dump"
    fi
  fi

  say "Writing the new settings"
  rename_settings "$keep/.env" >.env
  set_value .env SAMAN_BACKEND_IMAGE "$REGISTRY/backend:$VERSION"
  set_value .env SAMAN_FRONTEND_IMAGE "$REGISTRY/frontend:$VERSION"
  set_value .env POSTGRES_USER "$newuser"
  set_value .env POSTGRES_DB "$newdb"
  # A local language model keeps its file and the name it is asked by.
  if [ -f "$(value_of .env SAMAN_AI_MODEL_DIR || true)/work-assistant.gguf" ] || [ -f models/work-assistant.gguf ]; then
    [ -n "$(value_of .env SAMAN_AI_MODEL_FILE)" ] || set_value .env SAMAN_AI_MODEL_FILE work-assistant.gguf
    [ -n "$(value_of .env SAMAN_AI_MODEL_NAME)" ] || set_value .env SAMAN_AI_MODEL_NAME work-assistant
  fi
  cp "$new/docker-compose.yml" docker-compose.yml

  say "Starting Saman"
  docker compose up -d || die "Saman did not start. Look at 'docker compose logs'."
  # A started container is not a working one: wait until the app answers.
  port=$(value_of .env SAMAN_PUBLISH_PORT)
  addr=$(value_of .env SAMAN_PUBLISH_ADDR)
  case "$addr" in "" | 0.0.0.0) addr=127.0.0.1 ;; esac
  ok=0
  for _ in $(seq "${SAMAN_WAIT:-60}"); do
    if curl -fsS "http://$addr:${port:-3000}/api/v1/health" >/dev/null 2>&1; then ok=1; break; fi
    sleep 2
  done
  [ "$ok" = 1 ] || { docker compose logs --tail 20 backend frontend >&2; die "Saman does not answer."; }
  UNDO=""
  say "Done. The old settings and a database dump are in $keep/"
  echo "Changes you made to docker-compose.yml yourself are in $keep/docker-compose.yml: copy them over."
  exit 0
fi

# ---------------------------------------------------------------- installed without Docker
case "$(uname -s)" in
  Linux)
    [ "$(id -u)" -eq 0 ] || die "no work Compose setup in this folder. For an installation without Docker run: sudo bash migrate.sh"
    OS=linux SUDO=""
    OLD_CONF=/etc/work OLD_DATA=/var/lib/work
    CONF=/etc/saman DATA=/var/lib/saman
    ;;
  Darwin)
    OS=macos SUDO=sudo
    OLD_CONF=/usr/local/etc/work OLD_DATA=/usr/local/var/work
    CONF=/usr/local/etc/saman DATA=/usr/local/var/saman
    ;;
  *) die "unsupported system $(uname -s); on Windows use migrate.ps1" ;;
esac
OLD_ENV="$OLD_CONF/work.env"
$SUDO test -f "$OLD_ENV" || die "found neither a Compose setup here nor $OLD_ENV. Nothing was changed."
$SUDO test ! -f "$CONF/saman.env" || die "$CONF/saman.env exists already: this installation was migrated. Upgrade it with install.sh."

say "Moving this installation to Saman $VERSION"
if [ "$DRY" = 1 ]; then
  echo "Would: stop work, write $CONF/saman.env from $OLD_ENV, copy $OLD_DATA to $DATA, copy the database and install Saman."
  exit 0
fi
tmp=$(mktemp -d)
curl -fsSL "$RAW/deploy/native/install.sh" -o "$tmp/install.sh"
name="saman-$VERSION-$OS-$([ "$(uname -m)" = x86_64 ] && echo x64 || echo arm64).tar.gz"
say "Downloading $name"
curl -fsSL "https://github.com/usesaman/backend/releases/download/v$VERSION/$name" -o "$tmp/$name" ||
  die "release v$VERSION has no $name. Nothing was changed."

undo_native() {
  $SUDO rm -f "$CONF/saman.env"
  if [ "$OS" = linux ]; then
    systemctl disable --now saman-frontend saman-backend >/dev/null 2>&1 || true
    systemctl enable --now work-backend work-frontend
  else
    for s in saman-frontend saman-backend; do $SUDO launchctl bootout "system/com.usesaman.$s" 2>/dev/null || true; done
    for s in work-backend work-frontend; do $SUDO launchctl bootstrap system "/Library/LaunchDaemons/com.eversit.$s.plist"; done
  fi
}
UNDO=undo_native
say "Stopping work"
if [ "$OS" = linux ]; then
  systemctl stop work-frontend work-backend 2>/dev/null || true
else
  for s in work-frontend work-backend; do $SUDO launchctl bootout "system/com.eversit.$s" 2>/dev/null || true; done
fi

$SUDO cat "$OLD_ENV" >"$tmp/old.env"
rename_settings "$tmp/old.env" >"$tmp/saman.env"
sed -i.bak "s#$OLD_DATA/#$DATA/#g; s#$OLD_CONF/#$CONF/#g" "$tmp/saman.env"

url=$(value_of "$tmp/saman.env" SAMAN_DATABASE_URL)
case "$url" in
  postgres://work:*@127.0.0.1:*/work | postgres://work:*@localhost:*/work)
    say "Copying the database 'work' to 'saman'"
    pass=${url#postgres://work:}
    pass=${pass%@*}
    if [ "$OS" = linux ]; then
      pg() { (cd /tmp && su postgres -c "$(printf '%q ' "$@")"); }
    else
      BIN="$(brew --prefix postgresql@17)/bin"
      pg() { local c=$1; shift; "$BIN/$c" -h 127.0.0.1 -U postgres "$@"; }
    fi
    if [ -n "$(pg psql -qtAc "SELECT 1 FROM pg_database WHERE datname='saman'")" ]; then
      echo "A database 'saman' is left from an earlier attempt: it is renamed to '$aside'."
      pg psql -v ON_ERROR_STOP=1 -qc "ALTER DATABASE saman RENAME TO $aside"
    fi
    pg pg_dump -Fc work >"$tmp/database.dump"
    printf "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='saman') THEN CREATE ROLE saman LOGIN PASSWORD '%s'; END IF; END \$\$;\n" "$pass" | pg psql -v ON_ERROR_STOP=1 -q
    pg psql -v ON_ERROR_STOP=1 -qc "CREATE DATABASE saman OWNER saman"
    pg pg_restore --exit-on-error --no-owner --role=saman -d saman <"$tmp/database.dump"
    set_value "$tmp/saman.env" SAMAN_DATABASE_URL "postgres://saman:$pass@${url#*@}"
    sed -i.bak "s#\(SAMAN_DATABASE_URL=.*\)/work\$#\1/saman#" "$tmp/saman.env"
    ;;
  *) echo "The database is not the one install.sh set up: it keeps its name and is used as it is." ;;
esac

say "Copying uploads and backups"
$SUDO mkdir -p "$CONF" "$DATA"
for d in uploads backups; do
  if $SUDO test -d "$OLD_DATA/$d"; then $SUDO cp -Rp "$OLD_DATA/$d" "$DATA/"; fi
done
# On macOS the database files live below the data folder and keep running from there.
$SUDO install -m 600 -o "$([ "$OS" = linux ] && echo root || id -un)" "$tmp/saman.env" "$CONF/saman.env"

say "Installing Saman $VERSION"
bash "$tmp/install.sh" --url "$(value_of "$tmp/saman.env" SAMAN_FRONTEND_URL)" --bundle "$tmp/$name"
# The service account is new: it has to own what was copied.
if [ "$OS" = linux ]; then
  chown -R saman "$DATA"
  systemctl restart saman-backend saman-frontend
fi
UNDO=""
say "Removing the old services (files stay)"
if [ "$OS" = linux ]; then
  systemctl disable work-frontend work-backend >/dev/null 2>&1 || true
else
  for s in work-frontend work-backend; do $SUDO rm -f "/Library/LaunchDaemons/com.eversit.$s.plist"; done
fi

say "Done. work's folders ($OLD_CONF, $OLD_DATA) and its database are still there; delete them once you are sure."
