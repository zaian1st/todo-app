import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const sinkMessage = 'Unsafe DOM sink (SR-1/SR-4). Use textContent, input.value or setAttribute on safe attributes.';
const netMessage = 'No network calls in app code (SR-17).';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      // SR-2: no dynamic code
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      // SR-1 / SR-4: ban HTML-string sinks
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: sinkMessage },
        { property: 'outerHTML', message: sinkMessage },
        { property: 'insertAdjacentHTML', message: sinkMessage },
        { property: 'createContextualFragment', message: sinkMessage },
        { object: 'document', property: 'write', message: sinkMessage },
        { object: 'document', property: 'writeln', message: sinkMessage },
        { property: 'srcdoc', message: sinkMessage },
        { property: 'sendBeacon', message: netMessage },
        { object: 'window', property: 'fetch', message: netMessage },
        { object: 'globalThis', property: 'fetch', message: netMessage },
        { object: 'self', property: 'fetch', message: netMessage },
        { property: 'cssText', message: 'Do not set raw CSS text (SR-1). Use classes.' },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'DOMParser', message: sinkMessage },
        { name: 'fetch', message: netMessage },
        { name: 'XMLHttpRequest', message: netMessage },
        { name: 'WebSocket', message: netMessage },
        { name: 'EventSource', message: netMessage },
        { name: 'Worker', message: 'No workers (SR-2).' },
        { name: 'SharedWorker', message: 'No workers (SR-2).' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='setAttribute'][arguments.0.value=/^(href|src|style|srcdoc|action|formaction)$/i]",
          message: 'Do not set URL/style attributes from code (SR-1).',
        },
        {
          selector: "CallExpression[callee.property.name='setAttribute'][arguments.0.value=/^on/i]",
          message: 'No inline event-handler attributes (SR-1).',
        },
        {
          selector: "AssignmentExpression[left.type='MemberExpression'][left.property.name='href']",
          message: 'Do not assign .href (SR-1/SR-4).',
        },
        {
          selector: "CallExpression[callee.property.name='setAttributeNS'][arguments.1.value=/^on/i]",
          message: 'No inline event-handler attributes (SR-1).',
        },
        {
          selector: "CallExpression[callee.property.name='setAttributeNS'][arguments.1.type!='Literal']",
          message: 'setAttributeNS needs a literal attribute name (SR-1).',
        },
        {
          selector: "CallExpression[callee.property.name='setAttribute'][arguments.0.type!='Literal']",
          message: 'setAttribute needs a literal attribute name (SR-1).',
        },
        {
          selector: "CallExpression[callee.name=/^(setTimeout|setInterval)$/]:not([arguments.0.type=/^(ArrowFunctionExpression|FunctionExpression|Identifier)$/])",
          message: 'Timer callbacks must be functions, never strings (SR-2).',
        },
        {
          selector: "CallExpression[callee.object.name=/^(window|globalThis|self)$/][callee.property.name=/^(setTimeout|setInterval)$/]:not([arguments.0.type=/^(ArrowFunctionExpression|FunctionExpression|Identifier)$/])",
          message: 'Timer callbacks must be functions, never strings (SR-2).',
        },
        { selector: "NewExpression[callee.name=/^(Worker|SharedWorker)$/]", message: 'No workers (SR-2).' },
      ],
    },
  },
  {
    files: ['vite.config.ts', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
);
