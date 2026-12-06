// Used by scripts/check-connections.sh: prints the result and fills linkedin.authorUrn.
import fs from 'node:fs';

const m = /^MIMICHECK(.*)END$/.exec(process.env.MARKER ?? '');
const { report, linkedinSub } = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'));

const width = Math.max(...report.map((r) => r.account.length));
console.log();
for (const r of report) console.log(`${r.ok ? '✓' : '✗'} ${r.account.padEnd(width)}  ${r.detail}`);

const file = process.env.MIMI_CONFIG || 'config/mimi.config.json';
if (linkedinSub) {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  const urn = `urn:li:person:${linkedinSub}`;
  const current = config.linkedin?.authorUrn ?? '';
  if (!current || /YOUR_/.test(current)) {
    config.linkedin = { ...config.linkedin, authorUrn: urn };
    fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
    console.log(`\nSaved linkedin.authorUrn = ${urn} in ${file}. LinkedIn posts will go to your personal profile.`);
  } else if (current !== urn && current.startsWith('urn:li:person:')) {
    console.log(`\nNote: linkedin.authorUrn is ${current}, but the connected LinkedIn member is ${urn}.`);
  }
}

const failed = report.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} account(s) need attention. See docs/SETUP.md, step 11 and Troubleshooting.` : '\nAll accounts work.');
process.exit(failed ? 2 : 0);
