set -e
npm audit --audit-level=high &&
npm view node-forge@1.6.0 dist.integrity &&
dir=$(mktemp -d) &&
cp -r backend frontend server.js package*.json vercel.json "$dir/" &&
ln -s "$PWD/node_modules" "$dir/node_modules" &&
(cd "$dir" &&
env -i PATH="$PATH" HOME="$dir" node --test --test-concurrency=1 "backend/tests/*.test.js") &&
npm run build
