# Contributing to SSOJet AuthKit

Thank you for your interest in contributing to SSOJet AuthKit! This document provides guidelines and instructions for contributing.

## 📋 Code of Conduct

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md).

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- pnpm 8+
- Git

### Setup

1. Fork the repository
2. Clone your fork:

   ```bash
   git clone https://github.com/YOUR_USERNAME/ssojet-authkit.git
   cd ssojet-authkit
   ```

3. Install dependencies:

   ```bash
   pnpm install
   ```

4. Build all packages:

   ```bash
   pnpm -r build
   ```

5. Run tests:
   ```bash
   pnpm test
   ```

## 🏗️ Project Structure

```
ssojet-authkit/
├── packages/
│   ├── authkit-core/       # Types, schemas, errors, config
│   ├── authkit-react/      # React hooks and providers
│   ├── authkit-team/       # TeamManager widget
│   ├── authkit-next/       # Next.js route handlers
│   ├── authkit-webhooks/   # Webhook + SCIM provisioning
│   └── authkit-css/        # Theming and CSS tokens
├── examples/
│   └── next-app/           # Example Next.js application
└── docs/                   # Documentation
```

## 💻 Development Workflow

### Making Changes

1. Create a new branch:

   ```bash
   git checkout -b feature/your-feature-name
   ```

2. Make your changes following our coding standards

3. Add/update tests for your changes

4. Run linting and tests:

   ```bash
   pnpm lint
   pnpm test
   pnpm typecheck
   ```

5. Build packages:
   ```bash
   pnpm -r build
   ```

### Commit Messages

We follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat:` New feature
- `fix:` Bug fix
- `docs:` Documentation changes
- `style:` Code style changes (formatting, etc.)
- `refactor:` Code refactoring
- `test:` Adding or updating tests
- `chore:` Maintenance tasks

Example:

```
feat(authkit-team): add member search filter

- Add search input to members table
- Implement debounced search
- Update tests
```

### Pull Requests

1. Push your branch to your fork
2. Open a Pull Request against `main`
3. Fill out the PR template
4. Ensure all CI checks pass
5. Request review from maintainers

**PR Guidelines:**

- Keep PRs focused on a single concern
- Include tests for new features
- Update documentation as needed
- Add changeset for version bumps (see below)

## 📦 Changesets

We use [Changesets](https://github.com/changesets/changesets) for version management.

### Adding a Changeset

After making changes, add a changeset:

```bash
pnpm changeset
```

Follow the prompts:

1. Select packages affected by your changes
2. Choose bump type (major/minor/patch)
3. Write a summary of your changes

Example changeset:

```markdown
---
'@ssojet/ssokit-team': minor
'@ssojet/ssokit-react': patch
---

Add search functionality to TeamManager widget and fix useMembers hook pagination
```

## Releasing

Nothing reaches npm without a changeset. `.github/workflows/release.yml`:

1. On every push to `main`, the `version` job opens or updates a
   **Version Packages** PR from the pending changesets. It never publishes.
2. Merging that PR bumps the versions and writes each `CHANGELOG.md`. On that
   push there are no pending changesets, so the `publish` job runs
   `scripts/release.mjs`: it publishes a package only if its version is not on
   npm **and** its `CHANGELOG.md` has a heading for that version. Every other
   unpublished version is reported as blocked and skipped.
3. Before uploading, the job runs format, lint, typecheck, build, the
   `'use client'` check, the tests and publint/arethetypeswrong. It publishes
   with npm trusted publishing (OIDC) and provenance.

See what a release would publish, without publishing anything:

```bash
pnpm release:plan
```

### First publish of a package

Trusted publishing can only be configured for a package that already exists
on npm, so the first version needs a token:

1. Add changesets for the packages (`pnpm changeset`), merge, then review the
   Version Packages PR. Do not merge it yet.
2. Create a granular npm access token that can publish only `@ssojet/ssokit-*`,
   with a short expiry, and save it as the `NPM_TOKEN` secret of the `npm`
   environment of this repository.
3. Merge the Version Packages PR. The `publish` job publishes with the token
   (provenance is still attached).
4. On npmjs.com, for each package: Settings, Trusted publishing, GitHub
   Actions, repository `ssojet/ssokit`, workflow `release.yml`, environment
   `npm`.
5. Delete the `NPM_TOKEN` secret and revoke the token.

To retry a failed publish, run the Release workflow by hand
(workflow_dispatch). It defaults to a dry run; untick "dry run" to publish.

## 🧪 Testing

### Unit Tests

```bash
# Run all tests
pnpm test

# Run tests for specific package
pnpm -F @ssojet/ssokit-core test
```

### E2E Tests

```bash
pnpm test:e2e
```

### Test Coverage

Aim for >80% coverage for new code:

```bash
pnpm test:coverage
```

## 📝 Documentation

- Update README.md for user-facing changes
- Add JSDoc comments for public APIs
- Update docs/ for guides and tutorials
- Include code examples where helpful

## 🎨 Code Style

We use ESLint and Prettier for code formatting:

```bash
# Check formatting
pnpm format:check

# Auto-fix formatting
pnpm format

# Run linter
pnpm lint
```

**Style Guidelines:**

- Use TypeScript strict mode
- Prefer named exports over default exports
- Use async/await over promises
- Write descriptive variable names
- Add comments for complex logic

## 🐛 Reporting Bugs

Create an issue with:

- Clear title and description
- Steps to reproduce
- Expected vs actual behavior
- Environment details (Node version, OS, etc.)
- Code samples/screenshots if applicable

## 💡 Feature Requests

We welcome feature requests! Please:

- Check existing issues first
- Describe the use case
- Explain why this would benefit other users
- Be open to discussion and feedback

## 🔐 Security

Report security vulnerabilities to security@ssojet.com. Do not create public issues for security concerns.

## 📜 License

By contributing, you agree that your contributions will be licensed under the MIT License.

## ❓ Questions?

- Join our [Discord](https://discord.gg/ssojet)
- Check the [docs](https://docs.ssojet.com)
- Create a [GitHub Discussion](https://github.com/ssojet/ssojet-authkit/discussions)

---

Thank you for contributing to SSOJet AuthKit! 🎉
