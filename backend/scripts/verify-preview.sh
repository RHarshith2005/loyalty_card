set -e
npm audit --audit-level=high &&
node -p "require('node-forge/package.json').version" &&
dir=$(mktemp -d) &&
cp -r backend frontend server.js package*.json vercel.json "$dir/" &&
ln -s "$PWD/node_modules" "$dir/node_modules" &&
(cd "$dir" &&
env -i PATH="$PATH" HOME="$dir" node --test --test-concurrency=3 "backend/tests/*.test.js")
