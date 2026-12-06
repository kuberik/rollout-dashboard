#!/usr/bin/env bash
# Cut a release from a release-X.Y branch.
#
#   hack/release.sh branch [X.Y]   on main: create release-X.Y from HEAD
#                                  (default X.Y: the minor after the latest final tag)
#   hack/release.sh rc             on release-X.Y: tag the next vX.Y.Z-rc.N
#   hack/release.sh final          on release-X.Y: tag vX.Y.Z (the first one is X.Y.0,
#                                  later ones are patch releases)
#
# Every minor release line lives on its own release-X.Y branch. Release candidates
# and patch releases are tagged there, never on main, so main keeps moving while a
# release is being tested. Fixes land on main first and are cherry-picked onto the
# release branch.
#
# The tag is the whole release: the release workflow builds the frontend, publishes
# the image and attaches the manifests. The script only tags locally. It prints the push commands; the
# cut-release workflow runs it and pushes for you.

set -euo pipefail

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

cmd="${1:-}"
branch="$(git rev-parse --abbrev-ref HEAD)"

latest_final() { # latest vX.Y.Z tag (no pre-release suffix), or v0.0.0
  git tag --list 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1 || true
}

case "$cmd" in
branch)
  [[ "$branch" == "main" ]] || { echo "Error: run 'branch' on main (on $branch)" >&2; exit 1; }
  line="${2:-}"
  if [[ -z "$line" ]]; then
    last="$(latest_final)"; last="${last:-v0.0.0}"
    IFS=. read -r major minor _ <<<"${last#v}"
    line="${major}.$((minor + 1))"
  fi
  [[ "$line" =~ ^[0-9]+\.[0-9]+$ ]] || { echo "Error: release line must look like 1.2 (got '$line')" >&2; exit 1; }
  if git rev-parse -q --verify "refs/heads/release-${line}" >/dev/null ||
     git rev-parse -q --verify "refs/remotes/origin/release-${line}" >/dev/null; then
    echo "Error: release-${line} already exists" >&2; exit 1
  fi
  git checkout -b "release-${line}"
  echo "Created release-${line} from main. Next: hack/release.sh rc"
  echo "To push: git push origin release-${line}"
  exit 0
  ;;
rc|final) ;;
*) usage ;;
esac

[[ "$branch" =~ ^release-([0-9]+)\.([0-9]+)$ ]] ||
  { echo "Error: run '$cmd' on a release-X.Y branch (on $branch)" >&2; exit 1; }
line="${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"

# The next final version of this line: X.Y.0 until it ships, then the next patch.
last_patch="$(git tag --list "v${line}.*" | grep -E "^v${line//./\\.}\.[0-9]+$" | sed -E 's/.*\.//' | sort -n | tail -1 || true)"
if [[ -z "$last_patch" ]]; then next="v${line}.0"; else next="v${line}.$((last_patch + 1))"; fi

if [[ "$cmd" == "rc" ]]; then
  last_rc="$(git tag --list "${next}-rc.*" | sed -E 's/.*-rc\.//' | grep -E '^[0-9]+$' | sort -n | tail -1 || true)"
  if [[ -z "$last_rc" ]]; then version="${next}-rc.0"; else version="${next}-rc.$((last_rc + 1))"; fi
else
  version="$next"
fi

if git rev-parse -q --verify "refs/tags/${version}" >/dev/null; then
  echo "Error: tag ${version} already exists" >&2; exit 1
fi

echo "Release line: ${line}"
echo "New version:  ${version}"

git tag -a "${version}" -m "Release ${version}"

echo "Created ${version} on ${branch}."
echo "To push:"
echo "  git push origin ${branch}"
echo "  git push origin ${version}"
