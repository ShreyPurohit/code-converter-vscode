import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runTests } from '@vscode/test-electron';

const ROOT = path.resolve(__dirname, '../../..');

/**
 * Runs the suite in the oldest supported and the current version of VS Code.
 * One at a time: undo is unreliable while two test windows are open.
 */
async function main(): Promise<void> {
    const { engines } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    for (const version of [engines.vscode.replace('^', ''), 'stable']) {
        // A fresh profile, so settings from an earlier run cannot affect the result.
        const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'code-converter-'));
        try {
            await runTests({
                version,
                extensionDevelopmentPath: ROOT,
                extensionTestsPath: path.join(__dirname, 'suite.js'),
                launchArgs: ['--disable-extensions', `--user-data-dir=${profile}`]
            });
        } finally {
            fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        }
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
