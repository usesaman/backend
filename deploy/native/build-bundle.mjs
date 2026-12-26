#!/usr/bin/env node
// Packs a release bundle that runs without Docker: the backend binary and the Next.js standalone
// frontend, laid out exactly like the container images (see the Dockerfiles).
//
//   cargo build --release && npm ci && npx nx run-many -t build -p backend,frontend
//   node deploy/native/build-bundle.mjs 0.6.0
//
// Result: dist/bundles/saman-<version>-<os>-<arch>.tar.gz and a matching .sha256 file. The bundle is
// platform specific (the backend is native code, and the frontend's image library, sharp, ships native
// code), so build it on the platform it is for. CI does this for every release (bundles.yml).
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  chmodSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { arch, platform } from 'node:os';

const version = (process.argv[2] ?? 'dev').replace(/^v/, '');
const root = resolve(import.meta.dirname, '../..');
// The web app, built (`nx run frontend:build`).
const web = resolve(process.env.FRONTEND_DIR ?? join(root, 'apps/frontend'));
const os = { win32: 'windows', darwin: 'macos', linux: 'linux' }[platform()];
const cpu = { x64: 'x64', arm64: 'arm64' }[arch()];
if (!os || !cpu)
  throw new Error(`unsupported platform ${platform()}/${arch()}`);

const exe = os === 'windows' ? '.exe' : '';
const backend = join(root, 'target/release', `saman-backend${exe}`);
const standalone = join(web, '.next/standalone');
const statics = join(web, '.next/static');
for (const p of [backend, standalone, statics]) {
  if (!existsSync(p))
    throw new Error(
      `${p} is missing: run \`npx nx run-many -t build -p backend,frontend\` first`,
    );
}

const name = `saman-${version}-${os}-${cpu}`;
const out = join(root, 'dist/bundles');
const stage = join(out, name);
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, 'bin'), { recursive: true });

cpSync(backend, join(stage, 'bin', `saman-backend${exe}`));
if (os !== 'windows') chmodSync(join(stage, 'bin/saman-backend'), 0o755);
// Same layout as the frontend image: standalone at the top, static files and public folder beside the app.
// Next mirrors the workspace (dependencies at the top, the app in apps/frontend); one folder here.
cpSync(join(standalone, 'node_modules'), join(stage, 'frontend/node_modules'), {
  recursive: true,
  verbatimSymlinks: true,
});
cpSync(join(standalone, 'apps/frontend'), join(stage, 'frontend'), {
  recursive: true,
});
cpSync(statics, join(stage, 'frontend/.next/static'), {
  recursive: true,
});
cpSync(join(web, 'public'), join(stage, 'frontend/public'), { recursive: true });
cpSync(join(root, 'deploy/.env.example'), join(stage, 'env.example'));
writeFileSync(join(stage, 'VERSION'), `${version}\n`);

const archive = join(out, `${name}.tar.gz`);
// Relative paths and cwd: GNU tar (Git Bash on Windows) would read `F:` of a drive path as a remote host.
// bsdtar (Windows 10+, macOS) and GNU tar both understand the rest.
execFileSync('tar', ['-czf', `${name}.tar.gz`, name], {
  cwd: out,
  stdio: 'inherit',
});
rmSync(stage, { recursive: true, force: true });

const sum = createHash('sha256').update(readFileSync(archive)).digest('hex');
writeFileSync(`${archive}.sha256`, `${sum}  ${name}.tar.gz\n`);
console.log(`${archive}\nsha256 ${sum}`);
