# actions-matrix-demo

A tiny zero-dependency Node.js calculator used to demonstrate a GitHub
smaple changes
## Project layout

```
src/calc.js         Calculator functions (add, subtract, multiply, divide)
test/calc.test.js   Tests using the built-in node:test runner
```

## Run tests locally

```bash
npm test
```

Tests use Node's built-in test runner, so there are no dependencies to install.

## CI

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs the test suite
across a matrix of Node.js versions and operating systems.
