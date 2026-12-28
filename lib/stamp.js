// Vercel build step: adds ?v=<hash of the file> to every own script and stylesheet in the pages. Browsers keep those files for
// hours, so without this a new page can run with old scripts. Only in the deployed copy; nothing is changed in the repository.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const dir = path.join(__dirname, '..', 'public');
let n = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
  const p = path.join(dir, f), html = fs.readFileSync(p, 'utf8');
  const out = html.replace(/((?:src|href)=")(\/?[\w./-]+\.(?:js|css))(?:\?[^"]*)?(")/g, (all, a, file, b) => {
    const target = path.join(dir, file);
    if (!fs.existsSync(target)) return all;
    n++;
    return `${a}${file}?v=${crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex').slice(0, 10)}${b}`;
  });
  if (out !== html) fs.writeFileSync(p, out);
}
console.log(`${n} links stamped`);
