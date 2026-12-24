# Releases and distribution

Source code is public on GitHub. npm publication is an explicit step requiring write access to the `mcp-singapore` package. A version in package.json is not necessarily available in the registry.

1. Update CHANGELOG.md and run `npm version <version> --no-git-tag-version`. Set the same version in both places in `server.json`; a test checks it.
2. Run `npm ci`, `npm run build`, `npm test`, `npm run docs:generate`, `npm run docs:check`, `npm run test:package`, and `npm audit`.
3. Review, commit, and push the changes. The server and User-Agent versions come from the package manifest. CI also verifies a package installed in an isolated directory.
4. With npm access configured, explicitly run `npm publish --access public`, using provenance when supported by the publication environment. Push workflows do not automatically publish to npm.
5. After successful publication, verify `npx --yes mcp-singapore@<version>` through a stdio client and create a matching tag/release.
6. To update the [MCP Registry](https://registry.modelcontextprotocol.io) entry, run `mcp-publisher login github` then `mcp-publisher publish` from the repository root. The npm version must be public first, because the registry checks its `mcpName`.

The archive contains dist, bundled metadata, the tool manifest, documentation, and maintenance scripts. It excludes .env files, credentials, and node_modules. A package name in package.json does not prove registry availability.
