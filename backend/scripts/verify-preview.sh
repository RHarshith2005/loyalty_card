set -e
dir=$(mktemp -d)
cp -r backend frontend server.js package*.json vercel.json "$dir/"
ln -s "$PWD/node_modules" "$dir/node_modules"
(cd "$dir" && env -i PATH="$PATH" HOME="$dir" node --input-type=module -e "import {waitUntil} from '@vercel/functions'; if(typeof waitUntil!=='function')throw Error('missing waitUntil')" && env -i PATH="$PATH" HOME="$dir" node --test --test-concurrency=3 "backend/tests/*.test.js")
