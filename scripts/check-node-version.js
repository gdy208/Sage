#!/usr/bin/env node
'use strict';

// The test suite runs migrations against the built-in node:sqlite driver.
// node:sqlite ships with Node >= 22.5, and Expo SDK 58 requires >= 22.13,
// so anything older cannot run the tests at all.
const MINIMUM_NODE = [22, 13, 0];

function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) {
      return left[index] - right[index];
    }
  }
  return 0;
}

const current = process.versions.node.split('.').map((part) => Number.parseInt(part, 10));

if (compareVersions(current, MINIMUM_NODE) < 0) {
  console.error(
    [
      '',
      `Sage tests require Node >= ${MINIMUM_NODE.join('.')} because they use the built-in node:sqlite driver.`,
      `Current version: ${process.versions.node}`,
      'Fix: run `nvm use` in this directory (.nvmrc pins Node 22), or put a Node >= 22.13 install first on PATH, then run `npm test` again.',
      '',
    ].join('\n'),
  );
  process.exit(1);
}
