import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import * as queriesModule from "@/github/queries";

const REPO_ROOT = path.resolve(__dirname, "../..");

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function stripGraphQLComments(query: string): string {
  return query.replace(/#.*$/gm, "");
}

describe("Rung 2 Guardrail: Metadata-Only GraphQL Query Safety", () => {
  const exportedQueries = Object.entries(queriesModule).filter(
    ([, value]) => typeof value === "string",
  ) as Array<[string, string]>;

  it("defines all GraphQL queries in src/github/queries.ts", () => {
    expect(exportedQueries.length).toBeGreaterThan(0);

    const allSrcFiles = collectTsFiles(path.join(REPO_ROOT, "src"));
    for (const file of allSrcFiles) {
      const rel = path.relative(REPO_ROOT, file);
      if (rel === "src/github/queries.ts") {
        continue;
      }

      const content = fs.readFileSync(file, "utf8");
      expect(
        /\/\*\s*GraphQL\s*\*\//.test(content),
        `${rel} must not define GraphQL queries outside src/github/queries.ts`,
      ).toBe(false);
      expect(
        /\b(query|mutation)\s+[A-Za-z0-9_]+\s*\(/.test(content),
        `${rel} must not embed GraphQL operations outside src/github/queries.ts`,
      ).toBe(false);
    }
  });

  it("contains zero GraphQL mutations", () => {
    for (const [name, rawQuery] of exportedQueries) {
      const query = stripGraphQLComments(rawQuery);
      expect(
        /\bmutation\b/i.test(query),
        `${name} must never contain a GraphQL mutation`,
      ).toBe(false);
      expect(
        /\bquery\b/.test(query),
        `${name} must be an explicit read-only GraphQL query`,
      ).toBe(true);
    }
  });

  it("contains zero file, blob, diff, source-code, or commit-message fields", () => {
    const forbiddenFields = [
      "blob",
      "tree",
      "entries",
      "object",
      "text",
      "rawText",
      "byteSize",
      "isBinary",
      "patch",
      "diff",
      "file",
      "files",
      "content",
      "contents",
      "additions",
      "deletions",
      "changedFiles",
      "bodyText",
      "bodyHTML",
      "message",
      "messageHeadline",
      "messageBody",
      "email",
      "oid",
    ];

    const forbiddenSelectionBlocks = ["author", "committer"];

    for (const [name, rawQuery] of exportedQueries) {
      const query = stripGraphQLComments(rawQuery);
      for (const field of forbiddenFields) {
        const fieldRegex = new RegExp(`\\b${field}\\b`, "i");
        expect(
          fieldRegex.test(query),
          `${name} must never request forbidden field "${field}"`,
        ).toBe(false);
      }
      for (const block of forbiddenSelectionBlocks) {
        const selectionRegex = new RegExp(`\\b${block}\\s*\\{`, "i");
        expect(
          selectionRegex.test(query),
          `${name} must never select "${block} { ... }" PII fields`,
        ).toBe(false);
      }
    }
  });
});
