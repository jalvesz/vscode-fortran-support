'use strict';

import { strictEqual, deepStrictEqual } from 'assert';
import * as path from 'path';

import {
  buildFpmRunArgs,
  parseFpmDebugPath,
  parseFpmTargetList,
  FPM_DEBUG_PATH_PREFIX,
} from '../../src/debug/fpm';

suite('fpm Debug Tests', () => {
  test('parses executable target names', () => {
    deepStrictEqual(parseFpmTargetList('Matched names:\ndemo\nmany targets\ntest-a\n'), [
      'demo',
      'many',
      'targets',
      'test-a',
    ]);
  });

  test('ignores fpm status lines', () => {
    deepStrictEqual(parseFpmTargetList('<ERROR> No executables\n<INFO> help\n+ demo\n'), []);
    deepStrictEqual(parseFpmTargetList('No tests to run\n'), []);
  });

  test('builds app runner arguments with debug profile', () => {
    deepStrictEqual(buildFpmRunArgs({ kind: 'app', name: 'demo' }, 'debug', 'gfortran'), [
      'run',
      'demo',
      '--profile',
      'debug',
      '--compiler',
      'gfortran',
      '--runner',
      `echo ${FPM_DEBUG_PATH_PREFIX}`,
    ]);
  });

  test('builds test and example runner arguments', () => {
    deepStrictEqual(buildFpmRunArgs({ kind: 'test', name: 'sample-test' }, 'debug'), [
      'test',
      'sample-test',
      '--profile',
      'debug',
      '--runner',
      `echo ${FPM_DEBUG_PATH_PREFIX}`,
    ]);
    deepStrictEqual(buildFpmRunArgs({ kind: 'example', name: 'demo' }, 'debug'), [
      'run',
      '--example',
      'demo',
      '--profile',
      'debug',
      '--runner',
      `echo ${FPM_DEBUG_PATH_PREFIX}`,
    ]);
  });

  test('parses runner output and preserves paths with spaces', () => {
    const executable = path.join('/tmp', 'fpm debug', 'demo');
    strictEqual(parseFpmDebugPath(`Building\n${FPM_DEBUG_PATH_PREFIX}${executable}\n`), executable);
  });
});
