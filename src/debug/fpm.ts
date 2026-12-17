'use strict';

import * as fs from 'fs';
import * as path from 'path';

import * as vscode from 'vscode';
import which from 'which';

import { spawnAsPromise } from '../util/tools';

export type FpmTargetKind = 'app' | 'test' | 'example';

export type FpmTarget = {
  kind: FpmTargetKind;
  name: string;
};

export const FPM_DEBUG_PATH_PREFIX = 'FPM_DEBUG_PATH:';

export function findFpmManifest(startPath: string): string | undefined {
  let directory = fs.statSync(startPath, { throwIfNoEntry: false })?.isDirectory()
    ? startPath
    : path.dirname(startPath);

  while (directory) {
    const manifest = path.join(directory, 'fpm.toml');
    if (fs.existsSync(manifest)) return manifest;
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
  return undefined;
}

export function parseFpmTargetList(output: string): string[] {
  const names = new Set<string>();
  let readingNames = false;
  for (const line of output.split(/\r?\n/)) {
    const value = line.trim();
    if (!value) continue;
    if (/^(?:Matched|Available) names:$/.test(value)) {
      readingNames = true;
      continue;
    }
    if (!readingNames) continue;
    for (const name of value.split(/\s+/)) {
      if (name && !name.includes('/') && !name.includes('\\')) names.add(name);
    }
  }
  return [...names];
}

export async function discoverFpmTargets(
  manifest: string,
  fpmExecutable = 'fpm'
): Promise<FpmTarget[]> {
  const cwd = path.dirname(manifest);
  const targets: FpmTarget[] = [];

  const queries: Array<{ kind: FpmTargetKind; args: string[] }> = [
    { kind: 'app', args: ['run', '--list'] },
    { kind: 'example', args: ['run', '--example', '--list'] },
    { kind: 'test', args: ['test', '--list'] },
  ];

  for (const query of queries) {
    try {
      const [stdout, stderr] = await spawnAsPromise(fpmExecutable, query.args, {
        cwd,
        env: process.env,
      });
      for (const name of parseFpmTargetList(`${stdout}\n${stderr}`)) {
        targets.push({ kind: query.kind, name });
      }
    } catch (error) {
      const details = Array.isArray(error) ? error.join('\n') : String(error);
      throw new Error(`Unable to discover fpm ${query.kind} targets:\n${details}`);
    }
  }
  return targets;
}

export function buildFpmRunArgs(target: FpmTarget, profile: string, compiler?: string): string[] {
  const args: string[] =
    target.kind === 'test'
      ? ['test', target.name]
      : target.kind === 'example'
        ? ['run', '--example', target.name]
        : ['run', target.name];

  args.push('--profile', profile);
  if (compiler) args.push('--compiler', compiler);
  args.push('--runner', `echo ${FPM_DEBUG_PATH_PREFIX}`);
  return args;
}

export function parseFpmDebugPath(output: string): string | undefined {
  for (const line of output.split(/\r?\n/)) {
    const index = line.indexOf(FPM_DEBUG_PATH_PREFIX);
    if (index >= 0) {
      const executable = line.slice(index + FPM_DEBUG_PATH_PREFIX.length).trim();
      if (executable) return executable;
    }
  }
  return undefined;
}

export async function resolveFpmExecutable(args: {
  manifest: string;
  target: FpmTarget;
  fpmExecutable?: string;
  profile?: string;
  compiler?: string;
}): Promise<string> {
  const cwd = path.dirname(args.manifest);
  const fpmExecutable = args.fpmExecutable ?? 'fpm';
  const runArgs = buildFpmRunArgs(args.target, args.profile ?? 'debug', args.compiler);

  try {
    const [stdout, stderr] = await spawnAsPromise(fpmExecutable, runArgs, {
      cwd,
      env: process.env,
    });
    const executable = parseFpmDebugPath(`${stdout}\n${stderr}`);
    if (!executable) {
      throw new Error(`fpm did not report an executable path.\n${stdout}\n${stderr}`);
    }
    if (!fs.existsSync(path.isAbsolute(executable) ? executable : path.resolve(cwd, executable))) {
      throw new Error(`fpm reported a missing executable: ${executable}`);
    }
    return path.isAbsolute(executable) ? executable : path.resolve(cwd, executable);
  } catch (error) {
    if (error instanceof Error) throw error;
    const details = Array.isArray(error) ? error.join('\n') : String(error);
    throw new Error(`Failed to build fpm target:\n${details}`);
  }
}

export async function findDebuggerExecutable(): Promise<string | undefined> {
  for (const name of process.platform === 'win32'
    ? ['gdb.exe', 'lldb.exe', 'lldb']
    : ['gdb', 'lldb']) {
    try {
      return await which(name);
    } catch {
      continue;
    }
  }
  return undefined;
}

export async function pickFpmTarget(
  manifest: string,
  fpmExecutable: string
): Promise<FpmTarget | undefined> {
  const targets = await discoverFpmTargets(manifest, fpmExecutable);
  if (targets.length === 0) return undefined;

  const selected = await vscode.window.showQuickPick(
    targets.map(target => ({
      label: target.name,
      description: target.kind,
      target,
    })),
    { placeHolder: 'Select an fpm executable target' }
  );
  return selected?.target;
}
