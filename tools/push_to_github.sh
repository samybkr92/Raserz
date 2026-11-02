#!/usr/bin/env bash
set -e

TARGET="$1"

if [ -z "$TARGET" ]; then
  echo "Usage: ./tools/push_to_github.sh <GITHUB_REPO_URL_OR_TOKEN>"
  echo "Example 1: ./tools/push_to_github.sh https://github.com/myuser/raserz.git"
  echo "Example 2: ./tools/push_to_github.sh https://ghp_YOUR_TOKEN@github.com/myuser/raserz.git"
  exit 1
fi

echo "==> Configuring remote 'origin' to: $TARGET"
git remote remove origin 2>/dev/null || true
git remote add origin "$TARGET"

echo "==> Verifying main branch..."
git branch -M main

echo "==> Pushing to GitHub main branch..."
git push -u origin main

echo "==> Successfully pushed to GitHub!"
