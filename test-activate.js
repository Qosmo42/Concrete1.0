// Starts the extension against a stand-in "vscode": catches anything that breaks activation,
// and commands or views that package.json declares but nothing registers.
const assert = require('assert');
const Module = require('module');
const pkg = require('./package.json');

const commands = new Set(), views = new Set();
// Any other member of the API: callable, constructible and endlessly nested.
const any = () => new Proxy(function () {}, {
    get: (t, key) => key === 'then' || typeof key === 'symbol' ? undefined : (t[key] ??= any()),
    apply: () => any(),
    construct: () => any()
});
const vscode = any();
vscode.commands.registerCommand = name => { commands.add(name); return any(); };
vscode.window.registerWebviewViewProvider = id => { views.add(id); return any(); };
vscode.window.createTreeView = id => { views.add(id); return any(); };
vscode.window.registerTreeDataProvider = id => { views.add(id); return any(); };
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'vscode' ? vscode : load.call(this, name, ...rest); };

require('./extension').activate({ subscriptions: [], secrets: any(), globalState: any(), workspaceState: any() });
assert.deepStrictEqual(pkg.contributes.commands.map(c => c.command).filter(c => !commands.has(c)), [], 'commands not registered');
assert.deepStrictEqual(Object.values(pkg.contributes.views).flat().map(v => v.id).filter(v => !views.has(v)), [], 'views not registered');
console.log('activate ok');
process.exit(0);
