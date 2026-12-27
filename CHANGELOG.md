# Change Log

All notable changes to the "Ternary ⇄ If-Else Converter" extension will be documented in this file.

## [Added]
- v0.0.1 Ternary ⇄ If-Else Converter
- v0.0.2 Toggle Button + Granular level conversion
    - Added Toggle Button To Enable And Disable Hover View
    - Added Granular level conversion
    - Complexity Support Increase
    - Updated Error Handling

## [Unreleased]

### Fixed
- Conversions now cover the whole statement (`return`, assignment or declaration) and keep the original behaviour.
- Conditions and branches get parentheses where they are needed, and strings are no longer re-indented.
- Code that cannot be converted safely is declined with a reason instead of producing invalid code.
- Toggling the converter no longer changes the `editor.hover.enabled` setting.
- Hovers no longer wait 100 ms, and repeated hovers no longer hang.

### Changed
- A ternary inside a larger expression, such as JSX or a function call, is shown as a preview without a copy link.
- An if-else that cannot be converted is explained only when hovering its condition.

### Added
- Tests that run the original and converted code and compare their behaviour.
