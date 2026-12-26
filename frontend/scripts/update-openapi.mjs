// Copies the API description of a backend release (or branch) into this repository; the client is
// generated from it. Usage: npm run update-openapi -- v0.6.0
import { writeFileSync } from 'node:fs';

const ref = process.argv[2] ?? 'main';
const url = `https://raw.githubusercontent.com/usesaman/backend/${ref}/openapi.json`;
const res = await fetch(url);
if (!res.ok) throw new Error(`${url}: ${res.status}`);
writeFileSync(new URL('../openapi.json', import.meta.url), await res.text());
console.log(`openapi.json is now that of ${ref}`);
