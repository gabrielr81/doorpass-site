// Stops a pull request from changing prices, legal pages or sign-up by accident (#79 undid all three on Dec 26, 2026).
// Runs from main's own copy (.github/workflows/guard.yml), reads only the list of changed files, and never runs the pull request's code.
// To make such a change on purpose, put this line in the pull request description:  Changes prices, terms or sign-up: yes
const LEGAL = /^public\/(terms|privacy)\.html$/;
const SIGNUP = /^public\/(start\/|js\/(signup|signup-adapter|pricing-calc)\.js$)/;
const PRICE = /\$\s?\d|\d\s?%/;
const DECLARED = /^\s*(?:[-*]\s*)?\**Changes prices, terms or sign-up:\**\s*yes\b/im;

function findings(files) {
  const out = [];
  for (const f of files) {
    const names = [f.filename, f.previous_filename].filter(Boolean);
    const hit = (re) => names.some((n) => re.test(n));
    if (hit(LEGAL)) out.push(`${f.filename}: legal page`);
    else if (hit(SIGNUP)) out.push(`${f.filename}: sign-up or price calculator`);
    else if (hit(/^public\/.*\.(html|js|txt)$/)) {
      // GitHub leaves the patch out when a file is very large: treat that as a possible price change.
      if (typeof f.patch !== 'string') { if (f.changes) out.push(`${f.filename}: too large to read, check it by hand`); continue; }
      if (f.patch.split('\n').some((l) => /^[+-]/.test(l) && PRICE.test(l))) out.push(`${f.filename}: a line with a price or a percentage`);
    }
    if (f.status === 'removed' && hit(/^test\//)) out.push(`${f.filename}: test removed`);
    if (f.status === 'removed' && hit(/^\.github\/workflows\/|^tools\/guard-prices\.js$/)) out.push(`${f.filename}: check removed`);
  }
  return out;
}
const declared = (body) => DECLARED.test(String(body || ''));

async function main() {
  const { REPO, PR, GH_TOKEN, API = 'https://api.github.com' } = process.env;
  const get = async (p) => {
    const r = await fetch(`${API}/repos/${REPO}/pulls/${PR}${p}`, { headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r.json();
  };
  const pr = await get('');
  const files = [];
  for (let page = 1; ; page += 1) {
    const list = await get(`/files?per_page=100&page=${page}`);
    files.push(...list);
    if (list.length < 100) break;
  }
  if (files.length !== pr.changed_files) throw new Error(`read ${files.length} of ${pr.changed_files} files`);
  const found = findings(files);
  if (!found.length) { console.log(`${files.length} files: no price, legal or sign-up changes.`); return; }
  console.log(`This pull request changes prices, legal pages, sign-up or the checks themselves:\n- ${found.join('\n- ')}`);
  if (declared(pr.body)) { console.log('\nThe description says this is on purpose.'); return; }
  console.log('\nIf that is on purpose and Gabriel approved it, add this line to the description:\nChanges prices, terms or sign-up: yes\nIf not, the branch is probably behind main: bring it up to date first.');
  process.exitCode = 1;
}
if (require.main === module) main().catch((e) => { console.error(`Guard could not finish: ${e.message}`); process.exitCode = 1; });
module.exports = { findings, declared };
