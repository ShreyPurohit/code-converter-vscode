# Ternary ⇄ If-Else Converter

Hover a ternary to read it as an `if-else`, or hover an `if-else` to read it as a ternary. When the result can safely replace your code, one click puts it in place.

![Hovering a ternary shows the if-else version](./assets/hover-ternary.png)

## How to use

There is nothing to set up. Hover one of these places:

- **Ternary:** the condition, the `?` or the `:`
- **If-else:** the `if`, the condition or the `else`

Code inside the branches stays quiet, so the hover does not get in the way while you read. In a nested conditional, hover an inner condition to convert only that part.

![Hovering an if statement shows the ternary version](./assets/hover-if-else.png)

Click **Replace** to swap the code in your file, or **Copy To Clipboard** to use it elsewhere. Undo works as usual.

You can also do it from the keyboard: put the cursor on one of the places above, open the Quick Fix menu (`Ctrl+.`, or `Cmd+.` on a Mac) and choose **Convert to if-else** or **Convert to ternary**. Your file only changes when you choose one of these.

## What can be replaced

| You hover | You get |
| --- | --- |
| A ternary that is returned, assigned, declared or used as a statement | The whole statement as an `if-else`, ready to use |
| A ternary inside JSX, a function call or another larger expression | A preview without links, because an `if-else` cannot go there |
| An `if-else` where every branch returns a value, assigns the same variable or is one expression | The ternary, ready to use |
| Any other `if-else` | The reason it cannot be converted, only when you hover the `if` or `else` |

![A ternary inside JSX is shown as a preview](./assets/hover-preview.png)

Three things to know:

- A `const` becomes a `let`, because the value is assigned inside the branches. TypeScript may infer a wider type.
- Comments between the branches can be lost. The hover and the menu tell you when that happens.
- Replaced code follows your indentation. Copied code does not, so your formatter may need to fix it.

## Examples

### Nested ternary

```javascript
const value = conditionA ? (conditionB ? 'B1' : 'B2') : 'A2';

// Converts to:
let value;
if (conditionA) {
    if (conditionB) {
        value = 'B1';
    } else {
        value = 'B2';
    }
} else {
    value = 'A2';
}
```

### If-else that returns

```javascript
if (order.isMember) {
    return order.total * 0.9;
} else {
    return order.total;
}

// Converts to:
return order.isMember ? order.total * 0.9 : order.total;
```

## Turn it off

Set `ternary-visualizer.enabled` to `false` in your settings. You can also turn it off for one language:

```json
"[javascript]": {
    "ternary-visualizer.enabled": false
}
```

## Supported languages

JavaScript, TypeScript, JavaScript React and TypeScript React. Requires VS Code 1.104 or newer.

## No hover?

- Hover the `if` keyword. If the code cannot be converted, that shows the reason.
- Check that the cursor is not inside a branch.
- Check for a syntax error close to the code. Errors elsewhere in the file are usually fine.
- Check that `editor.hover.enabled` is on in VS Code.

Still stuck? [Open an issue](https://github.com/ShreyPurohit/code-converter-vscode/issues) with the code you hovered.

## License

[MIT](./LICENSE)
