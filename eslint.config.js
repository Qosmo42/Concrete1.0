import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'src-tauri', 'src/lib/database.types.ts'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // Security: never render raw HTML from user content.
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Do not use dangerouslySetInnerHTML; it opens the app to XSS.',
        },
        {
          selector: 'JSXAttribute > Literal[value=/^\\s*(javascript|data|vbscript):/i]',
          message:
            'Script/data URLs in JSX attributes are an XSS risk. Use safeUrl() / <SafeLink>.',
        },
        {
          selector:
            "MemberExpression[property.name='innerHTML'], MemberExpression[property.name='outerHTML']",
          message: 'Do not write HTML strings into the DOM; render React elements instead.',
        },
        {
          selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
          message: 'Do not write HTML strings into the DOM; render React elements instead.',
        },
      ],
      'no-eval': 'error',
      'no-implied-eval': 'error',
    },
  },
)
