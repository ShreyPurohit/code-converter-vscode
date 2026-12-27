import * as vscode from 'vscode';
import { ConditionalActionProvider } from './providers/ConditionalActionProvider';
import { ConditionalHoverProvider, COPY_COMMAND, REPLACE_COMMAND } from './providers/ConditionalHoverProvider';
import { DocumentConverter } from './providers/DocumentConverter';
import { SUPPORTED_LANGUAGES } from './utils/ConditionalFinder';

export function activate(context: vscode.ExtensionContext) {
  const converter = new DocumentConverter();
  const actions = new ConditionalActionProvider(converter);

  context.subscriptions.push(
    vscode.languages.registerHoverProvider(SUPPORTED_LANGUAGES, new ConditionalHoverProvider(converter)),
    vscode.languages.registerCodeActionsProvider(SUPPORTED_LANGUAGES, actions, ConditionalActionProvider.metadata),
    vscode.commands.registerCommand(REPLACE_COMMAND, actions.replace, actions),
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
