# Change Log

All notable changes to the "Ternary ⇄ If-Else Converter" extension will be documented in this file.

## [0.1.1] - 2026-12-27

### Fixed
- The Replace link in the hover works for files on disk. It always said that the code had changed on Windows, and in folders with special characters elsewhere.
- Copy To Clipboard keeps text such as `%20` in your code as it is.

## [0.1.0] - 2026-12-27

### Added
- Replace a ternary or if-else in the editor, with the Replace link in the hover or the Quick Fix and Refactor menus. The new code follows the file's indentation.
- Tests that run the original and converted code and compare their behaviour, and checks inside the oldest supported and the current VS Code.

### Fixed
- Conversions now cover the whole statement (`return`, assignment or declaration) and keep the original behaviour.
- Conditions and branches get parentheses where they are needed, and strings are no longer re-indented.
- Code that cannot be converted safely is declined with a reason instead of producing invalid code.
- The extension no longer changes the `editor.hover.enabled` setting.
- Hovers no longer wait 100 ms, and repeated hovers no longer hang.
- Files with decorators, `<Type>value` assertions or a syntax error elsewhere now work.
- Copy links work when the code contains an unmatched parenthesis.

### Changed
- VS Code 1.104 or newer is now required.
- All libraries are updated, including the Babel 8 parser.
- A ternary inside a larger expression, such as JSX or a function call, is shown as a preview without links.
- The converter is on by default. Turn it off with the new `ternary-visualizer.enabled` setting, also per language.
- Hovers appear on the condition and on `?`, `:`, `if` and `else`, not on code inside the branches.
- An if-else that cannot be converted is explained only when hovering its `if` or `else`.
- Hovers also work in unsaved files.
- The parser loads on first use instead of at startup.

### Removed
- The status bar button and the toggle command, replaced by the setting. An earlier choice to enable or disable is not carried over.
- The two copy commands in the command palette, which did nothing useful there.

## [Added]
- v0.0.1 Ternary ⇄ If-Else Converter
- v0.0.2 Toggle Button + Granular level conversion
    - Added Toggle Button To Enable And Disable Hover View
    - Added Granular level conversion
    - Complexity Support Increase
    - Updated Error Handling
