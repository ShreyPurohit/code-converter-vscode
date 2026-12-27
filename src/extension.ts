import * as vscode from 'vscode';
import { ConditionalHoverProvider, COPY_COMMAND } from './providers/ConditionalHoverProvider';
import { SUPPORTED_LANGUAGES } from './utils/ConditionalFinder';

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.languages.registerHoverProvider(SUPPORTED_LANGUAGES, new ConditionalHoverProvider()),
    vscode.commands.registerCommand(COPY_COMMAND, async (code: string) => {
      await vscode.env.clipboard.writeText(code);
      vscode.window.showInformationMessage('Copied to Clipboard!');
    })
  );
}

export function deactivate() { }

/*
 * Copyright (c) 2025 Shrey Purohit.
 * This code is licensed under the MIT License.
 */
