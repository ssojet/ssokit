# @ssojet/ssokit-css

CSS tokens, theme presets, and Tailwind configuration for SSOJet AuthKit.

## Features

- **CSS custom properties** for complete UI theming
- **Four built-in presets**: light, dark, minimal, enterprise
- **Tailwind preset** for utility-first styling
- **Type-safe theme tokens** with TypeScript

## Installation

```bash
pnpm add @ssojet/ssokit-css
```

## Usage

### Import CSS

```typescript
import '@ssojet/ssokit-css/styles.css';
```

### Apply Theme via Class

```tsx
<div className="sk-root sk-theme-dark">{/* Your AuthKit widgets */}</div>
```

### Apply Theme via JavaScript

```typescript
import { applyTheme } from '@ssojet/ssokit-css';

const element = document.querySelector('.sk-root');
applyTheme(element, 'dark');

// Or with custom tokens
applyTheme(element, {
  primary: '#2563eb',
  radius: '12px',
  fontSize: '16px',
});
```

### Tailwind Integration

```javascript
// tailwind.config.js
module.exports = {
  presets: [require('@ssojet/ssokit-css/tailwind/preset.cjs')],
  content: ['./node_modules/@ssojet/**/*.{js,ts,jsx,tsx}', './app/**/*.{ts,tsx}'],
};
```

Then use Tailwind utilities:

```tsx
<button className="bg-sk-primary text-sk-primary-fg rounded-sk h-sk-input">Click me</button>
```

## Theme Presets

### Light (default)

Clean, bright interface with subtle shadows.

### Dark

High-contrast dark mode optimized for low-light environments.

### Minimal

Flat design with minimal shadows and borders.

### Enterprise

Professional, polished look with refined typography.

## Customization

Override any CSS variable:

```css
.sk-root {
  --sk-primary: #8b5cf6;
  --sk-radius: 16px;
  --sk-shadow: 0 8px 16px rgba(0, 0, 0, 0.1);
}
```

## Available CSS Variables

**Colors:** `--sk-bg`, `--sk-fg`, `--sk-primary`, `--sk-danger`, `--sk-success`, `--sk-warning`, `--sk-info`, `--sk-border`

**Layout:** `--sk-radius`, `--sk-spacing`, `--sk-shadow`

**Typography:** `--sk-font-size`, `--sk-font-family`, `--sk-line-height`

**Input:** `--sk-input-h`

**Focus:** `--sk-ring`

See `src/tokens.css` for the complete list.

## License

MIT
