import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as vm from 'node:vm';

const VALID_IDENTIFIER_RE = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/;

function safeStringify(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

async function runBenchmarkIsolated(entryFunctionName, userCode, testCases) {
  const testDetails = [];
  if (typeof entryFunctionName !== 'string' || !VALID_IDENTIFIER_RE.test(entryFunctionName)) {
    return {
      passed: false,
      totalTests: testCases.length,
      passedTests: 0,
      error: 'Invalid entryFunctionName identifier.',
      testDetails,
    };
  }

  try {
    const sandboxContext = vm.createContext(
      {
        console: { log: () => {}, warn: () => {}, error: () => {} },
        Math,
        Array,
        Object: Object.freeze({ ...Object }),
        String,
        Number,
        Boolean,
        Date,
        Map,
        Set,
        __testInput: [],
      },
      { codeGeneration: { strings: false, wasm: false } },
    );

    const script = new vm.Script(`
      ${userCode}
      if (typeof ${entryFunctionName} !== 'function') {
        throw new Error('Function ${entryFunctionName} is not defined.');
      }
    `);
    script.runInContext(sandboxContext, { timeout: 2000 });

    let passedCount = 0;
    const runnerScript = new vm.Script(`${entryFunctionName}(...__testInput)`);

    for (let i = 0; i < testCases.length; i++) {
      const tc = testCases[i];
      sandboxContext.__testInput = tc.input;
      const actual = runnerScript.runInContext(sandboxContext, { timeout: 1500 });
      const actualSerialized = safeStringify(actual);
      const expectedSerialized = safeStringify(tc.expected);
      const passed =
        actualSerialized !== null &&
        expectedSerialized !== null &&
        actualSerialized === expectedSerialized;

      if (passed) passedCount++;
      testDetails.push({
        caseIndex: i + 1,
        passed,
        expected: tc.expected,
        actual: actualSerialized !== null ? actual : '[Unserializable Result]',
      });
    }

    return {
      passed: passedCount === testCases.length,
      totalTests: testCases.length,
      passedTests: passedCount,
      testDetails,
    };
  } catch (err) {
    return {
      passed: false,
      totalTests: testCases.length,
      passedTests: 0,
      error: err.message,
      testDetails,
    };
  }
}

describe('CodeSandboxService VM Hardening (Issue #7782)', () => {
  it('runs valid solutions and passes test cases', async () => {
    const res = await runBenchmarkIsolated(
      'add',
      'function add(a, b) { return a + b; }',
      [{ input: [2, 3], expected: 5 }],
    );
    assert.equal(res.passed, true);
    assert.equal(res.passedTests, 1);
  });

  it('rejects entryFunctionName code injection', async () => {
    const res = await runBenchmarkIsolated(
      "add; throw new Error('pwn') //",
      'function add(a, b) { return a + b; }',
      [{ input: [2, 3], expected: 5 }],
    );
    assert.equal(res.passed, false);
    assert.match(res.error, /Invalid entryFunctionName identifier/);
  });

  it('blocks Function constructor and eval code generation inside vm', async () => {
    const res = await runBenchmarkIsolated(
      'solve',
      "function solve() { return (() => {}).constructor('return 42')(); }",
      [{ input: [], expected: 42 }],
    );
    assert.equal(res.passed, false);
    assert.match(res.error, /Code generation from strings disallowed/);
  });

  it('handles circular return values safely without throwing TypeError', async () => {
    const res = await runBenchmarkIsolated(
      'solve',
      'function solve() { const a = {}; a.self = a; return a; }',
      [{ input: [], expected: {} }],
    );
    assert.equal(res.passed, false);
    assert.equal(res.testDetails.length, 1);
    assert.equal(res.testDetails[0].actual, '[Unserializable Result]');
  });
});
