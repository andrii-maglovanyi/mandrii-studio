#!/usr/bin/env bash
# Vendor selected obra/superpowers skills into .agents/skills/ and link them into tool folders.
#
# Usage: scripts/update-superpowers.sh [ref]
#   ref  tag, branch or commit SHA (default: latest release tag)
#
# Config:  .agents/superpowers/skills.txt     which skills to vendor
#          .agents/superpowers/link-dirs.txt  tool folders to symlink into (e.g. .kiro/skills)
# Output:  .agents/superpowers/VERSION, LICENSE, installed.txt
set -euo pipefail

REPO_URL="https://github.com/obra/superpowers.git"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONF="$ROOT/.agents/superpowers"
SKILLS_DIR="$ROOT/.agents/skills"

read_list() { sed -e 's/#.*//' -e 's/[[:space:]]*$//' -e '/^$/d' "$1"; }

# Relative path from link dir to .agents/skills, e.g. .kiro/skills -> ../../.agents/skills
rel_prefix() {
  local depth
  depth=$(printf '%s' "$1" | awk -F/ '{print NF}')
  local p=""
  for _ in $(seq 1 "$depth"); do p="../$p"; done
  printf '%s.agents/skills' "$p"
}

REF="${1:-}"
if [ -z "$REF" ]; then
  REF=$(git ls-remote --tags --refs "$REPO_URL" 'v*' | awk -F/ '{print $3}' | sort -V | tail -1)
  [ -n "$REF" ] || { echo "Could not find a release tag" >&2; exit 1; }
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

echo "Fetching superpowers $REF ..."
git -C "$TMP" init -q
git -C "$TMP" fetch -q --depth 1 "$REPO_URL" "$REF"
git -C "$TMP" checkout -q FETCH_HEAD
SHA=$(git -C "$TMP" rev-parse HEAD)

WANTED=$(read_list "$CONF/skills.txt")
LINK_DIRS=$(read_list "$CONF/link-dirs.txt")

# Fail before touching anything if a wanted skill is missing upstream.
for s in $WANTED; do
  [ -f "$TMP/skills/$s/SKILL.md" ] || { echo "Skill '$s' not found in superpowers $REF" >&2; exit 1; }
done

# Remove skills dropped from skills.txt since the last run.
if [ -f "$CONF/installed.txt" ]; then
  for s in $(read_list "$CONF/installed.txt"); do
    if ! printf '%s\n' $WANTED | grep -qx "$s"; then
      echo "Removing $s"
      rm -rf "${SKILLS_DIR:?}/$s"
      for d in $LINK_DIRS; do [ -L "$ROOT/$d/$s" ] && rm "$ROOT/$d/$s"; done
    fi
  done
fi

for s in $WANTED; do
  rm -rf "${SKILLS_DIR:?}/$s"
  cp -R "$TMP/skills/$s" "$SKILLS_DIR/$s"
  for d in $LINK_DIRS; do
    mkdir -p "$ROOT/$d"
    target="$ROOT/$d/$s"
    if [ -e "$target" ] && [ ! -L "$target" ]; then
      echo "Skipping link $d/$s: a real file or folder is already there" >&2
      continue
    fi
    ln -sfn "$(rel_prefix "$d")/$s" "$target"
  done
done

cp "$TMP/LICENSE" "$CONF/LICENSE"
printf '%s\n' "$WANTED" > "$CONF/installed.txt"
printf 'repo: %s\nref: %s\ncommit: %s\n' "$REPO_URL" "$REF" "$SHA" > "$CONF/VERSION"

echo "Installed superpowers $REF (${SHA:0:7}):"
printf '  %s\n' $WANTED
echo "Review with: git status && git diff --stat"
