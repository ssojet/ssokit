/**
 * Tailwind CSS preset for SSOJet AuthKit
 * 
 * Usage in tailwind.config.js:
 * 
 * module.exports = {
 *   presets: [require('@ssojet/ssokit-css/tailwind/preset.cjs')],
 *   content: [
 *     './node_modules/@ssojet/**\/*.{js,ts,jsx,tsx}',
 *     './app/**\/*.{ts,tsx}'
 *   ]
 * }
 */

const preset = {
  theme: {
    extend: {
      colors: {
        sk: {
          bg: 'var(--sk-bg)',
          'bg-subtle': 'var(--sk-bg-subtle)',
          'bg-muted': 'var(--sk-bg-muted)',
          'bg-hover': 'var(--sk-bg-hover)',
          'bg-active': 'var(--sk-bg-active)',
          fg: 'var(--sk-fg)',
          'fg-subtle': 'var(--sk-fg-subtle)',
          'fg-muted': 'var(--sk-fg-muted)',
          border: 'var(--sk-border)',
          'border-hover': 'var(--sk-border-hover)',
          primary: 'var(--sk-primary)',
          'primary-hover': 'var(--sk-primary-hover)',
          'primary-fg': 'var(--sk-primary-fg)',
          danger: 'var(--sk-danger)',
          'danger-hover': 'var(--sk-danger-hover)',
          'danger-fg': 'var(--sk-danger-fg)',
          success: 'var(--sk-success)',
          'success-fg': 'var(--sk-success-fg)',
          warning: 'var(--sk-warning)',
          'warning-fg': 'var(--sk-warning-fg)',
          info: 'var(--sk-info)',
          'info-fg': 'var(--sk-info-fg)',
        },
      },
      borderRadius: {
        sk: 'var(--sk-radius)',
        'sk-sm': 'var(--sk-radius-sm)',
        'sk-lg': 'var(--sk-radius-lg)',
        'sk-full': 'var(--sk-radius-full)',
      },
      spacing: {
        sk: 'var(--sk-spacing)',
        'sk-xs': 'var(--sk-spacing-xs)',
        'sk-sm': 'var(--sk-spacing-sm)',
        'sk-md': 'var(--sk-spacing-md)',
        'sk-lg': 'var(--sk-spacing-lg)',
        'sk-xl': 'var(--sk-spacing-xl)',
      },
      boxShadow: {
        sk: 'var(--sk-shadow)',
        'sk-sm': 'var(--sk-shadow-sm)',
        'sk-md': 'var(--sk-shadow-md)',
        'sk-lg': 'var(--sk-shadow-lg)',
      },
      height: {
        'sk-input': 'var(--sk-input-h)',
        'sk-input-sm': 'var(--sk-input-h-sm)',
        'sk-input-lg': 'var(--sk-input-h-lg)',
      },
      fontSize: {
        sk: 'var(--sk-font-size)',
      },
      fontFamily: {
        sk: 'var(--sk-font-family)',
      },
      ringWidth: {
        sk: 'var(--sk-ring-width)',
      },
      ringOffsetWidth: {
        sk: 'var(--sk-ring-offset)',
      },
    },
  },
  plugins: [],
};

// Assigned one by one so that Node can see the names when this file is
// imported from ESM (cjs-module-lexer does not read object literals).
exports.theme = preset.theme;
exports.plugins = preset.plugins;
