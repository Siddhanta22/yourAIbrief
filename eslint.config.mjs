import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', 'src/generated/**'] },
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Existing code leans on `any`; flag it without failing CI while it's paid down.
      '@typescript-eslint/no-explicit-any': 'warn',
      'react/no-unescaped-entities': 'off',
      // New React Compiler rules. Pages load their data in effects today; warn until P0 and the redesign rewrite them.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
    },
  },
  { files: ['*.config.js'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
];

export default config;
