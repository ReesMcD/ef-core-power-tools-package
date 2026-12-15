// efcpt --update. A copy installed from a release reinstalls the latest release with npm; a checkout pulls and
// rebuilds (scripts/update.mjs).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetUrl, latestReleaseTag, packageAsset, packageInfo, type PackageInfo } from '../release.js';
import type { Output } from './common.js';

/** Runs scripts/update.mjs, which pulls this checkout and rebuilds what changed. */
function updateCheckout(io: Output): number {
  const script = fileURLToPath(new URL('../../scripts/update.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [script], { stdio: 'inherit' });
  if (result.error) {
    io.err(`error: could not run ${script}: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

/**
 * The npm of the Node running efcpt-cli, run by that same Node. Running npm's own script (`npm` starts with
 * `#!/usr/bin/env node`) would let asdf or nvm switch to the Node version pinned in the current folder, and the
 * update would land in that version's global folder instead of where efcpt-cli runs from.
 */
function npmCommand(): { command: string; args: string[]; shell: boolean } {
  const nodeDir = path.dirname(process.execPath);
  const npmCli =
    process.platform === 'win32'
      ? path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js')
      : path.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (existsSync(npmCli)) return { command: process.execPath, args: [npmCli], shell: false };
  // npm is npm.cmd on Windows, which only runs through the shell
  return { command: 'npm', args: [], shell: process.platform === 'win32' };
}

/**
 * The npm prefix this copy of efcpt-cli is installed under (<prefix>/lib/node_modules/efcpt-cli, or
 * <prefix>\node_modules\efcpt-cli on Windows), so the update replaces this copy and not another one.
 */
export function installPrefix(
  packageRoot: string,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const nodeModules = path.dirname(packageRoot);
  if (path.basename(nodeModules) !== 'node_modules') return undefined;
  const parent = path.dirname(nodeModules);
  return platform !== 'win32' && path.basename(parent) === 'lib' ? path.dirname(parent) : parent;
}

export interface ReleaseUpdateOptions {
  info: PackageInfo;
  env: NodeJS.ProcessEnv;
  io: Output;
  /** Command (and leading arguments) used instead of npm (tests). */
  npm?: string[];
  /** Where to install; defaults to where this copy is installed. */
  prefix?: string;
}

/** Installs the latest release over this one, unless this is it. */
export async function updateFromRelease(options: ReleaseUpdateOptions): Promise<number> {
  const { info, env, io } = options;
  let latest: string;
  try {
    latest = await latestReleaseTag(env);
  } catch (error) {
    io.err(`error: ${(error as Error).message}`);
    return 1;
  }
  if (latest === info.efcptRelease) {
    io.out(`Already up to date: efcpt-cli ${info.version} (${latest}).`);
    return 0;
  }

  const url = assetUrl(env, latest, packageAsset);
  io.out(`Updating efcpt-cli from ${info.efcptRelease} to ${latest}...`);
  const [command, ...leading] = options.npm ?? [];
  const npm = command ? { command, args: leading, shell: false } : npmCommand();
  const prefix =
    options.prefix ?? installPrefix(fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, ''));
  const install = [
    'install',
    '--global',
    ...(prefix ? ['--prefix', prefix] : []),
    '--no-audit',
    '--no-fund',
    url,
  ];
  const result = spawnSync(npm.command, [...npm.args, ...install], {
    stdio: 'inherit',
    shell: npm.shell,
    env,
  });
  if (result.error || result.status !== 0) {
    io.err(
      `error: the update failed${result.error ? `: ${result.error.message}` : ''}. Run it yourself:\n` +
        `  npm install --global ${prefix ? `--prefix "${prefix}" ` : ''}${url}`,
    );
    return 1;
  }
  io.out(`Updated to ${latest}.`);
  return 0;
}

export async function runUpdate(env: NodeJS.ProcessEnv, io: Output): Promise<number> {
  const info = packageInfo();
  return info.efcptRelease ? updateFromRelease({ info, env, io }) : updateCheckout(io);
}
