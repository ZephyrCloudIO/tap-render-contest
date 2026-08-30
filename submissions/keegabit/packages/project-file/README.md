# Gridline project files

`@tap-daw/project-file` defines Gridline's portable, versioned project container. It is deliberately independent of the Studio model so future Gridline hosts can reuse the envelope while validating their own project schema.

## Format

Project files use the `.gridline` extension and the `application/vnd.gridline.project+json` MIME type. Version 1 contains:

- the complete host-owned project state;
- an explicit file and project-schema version;
- the exporting Gridline version and save timestamp;
- referenced binary assets encoded in the file; and
- a SHA-256 checksum and byte length for every asset.

Parsing rejects malformed JSON, unknown file versions, duplicate assets, non-JSON project values, invalid base64, truncated assets, and checksum failures. Studio supplies the `DawProject` validator and owns project-schema migrations.

## API

- `createProjectFile` validates and creates a project container.
- `serializeProjectFile` and `projectFileBlob` produce the portable file.
- `parseProjectFile` validates the envelope and host state.
- `readProjectFile` decodes and verifies every embedded asset.

Run `pnpm --filter @tap-daw/project-file typecheck` and `pnpm --filter @tap-daw/project-file test` from the workspace root.

## Non-goals

The package does not own Studio's autosave policy, mutate project state, choose file-picker UI, or know plugin parameter schemas. Studio materializes and validates those schemas before it crosses this boundary.
