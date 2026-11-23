/**
 * The web's rule, natively: feature code builds from the design system, so a
 * screen can never draw a raw `Text` with its own font or a `TextInput`
 * without a label (CLAUDE.md "No raw host elements in feature code").
 */
module.exports = {
  root: true,
  extends: '@react-native',
  rules: {
    // `void promise()` marks a deliberately unawaited call, as on the web.
    'no-void': 'off',
  },
  ignorePatterns: ['src/theme/tokens.generated.ts', 'e2e/**'],
  overrides: [
    {
      files: ['src/features/**/*.{ts,tsx}', 'src/navigation/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'react-native',
                importNames: ['Text', 'TextInput', 'Button', 'TouchableOpacity'],
                message: 'Use the design system (UbText, UbField, UbButton) — src/design-system.',
              },
            ],
          },
        ],
      },
    },
  ],
};
