import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../..");

function collectSourceFiles(dir: string, excludedPrefixes: string[] = []): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }

  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(REPO_ROOT, fullPath);

    if (excludedPrefixes.some((prefix) => relPath.startsWith(prefix))) {
      continue;
    }

    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath, excludedPrefixes));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("Rung 2 Guardrail: Bucket Boundaries", () => {
  it("keeps src/core/ strictly pure (zero I/O, zero process.env, zero Next/React/GitHub imports)", () => {
    const coreFiles = collectSourceFiles(path.join(REPO_ROOT, "src/core"));
    expect(coreFiles.length).toBeGreaterThan(0);

    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: "process.env", regex: /\bprocess\.env\b/ },
      { label: "fetch() I/O", regex: /\bfetch\s*\(/ },
      { label: "node:* import", regex: /from\s+["']node:/ },
      {
        label: "Node I/O module import",
        regex: /from\s+["'](fs|path|http|https|net|child_process|crypto|os)["']/,
      },
      { label: "Next.js import", regex: /from\s+["']next(\/|["'])/ },
      { label: "React import", regex: /from\s+["']react(\/|["']|-dom)/ },
      { label: "server-only import", regex: /["']server-only["']/ },
      { label: "src/github import", regex: /from\s+["'](@\/github|\.\.\/github)/ },
      { label: "browser DOM globals", regex: /\b(window|document)\./ },
    ];

    for (const file of coreFiles) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(REPO_ROOT, file);

      for (const rule of forbiddenPatterns) {
        expect(
          rule.regex.test(content),
          `${rel} must not contain ${rule.label}`,
        ).toBe(false);
      }
    }
  });

  it("blocks GITHUB_TOKEN and direct src/github imports from UI code", () => {
    const uiFiles = [
      ...collectSourceFiles(path.join(REPO_ROOT, "src/components")),
      ...collectSourceFiles(path.join(REPO_ROOT, "src/app"), ["src/app/api"]),
    ];
    expect(uiFiles.length).toBeGreaterThan(0);

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(REPO_ROOT, file);

      expect(
        /\bGITHUB_TOKEN\b/.test(content),
        `${rel} must never reference GITHUB_TOKEN`,
      ).toBe(false);
      expect(
        /from\s+["'](@\/github|.*\/github(\/|$))/.test(content),
        `${rel} must never import from src/github/`,
      ).toBe(false);
      expect(
        /api\.github\.com/.test(content),
        `${rel} must never call GitHub directly`,
      ).toBe(false);
    }
  });

  it("enforces import 'server-only' in every module under src/github/", () => {
    const githubFiles = collectSourceFiles(path.join(REPO_ROOT, "src/github"));
    expect(githubFiles.length).toBeGreaterThan(0);

    for (const file of githubFiles) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(REPO_ROOT, file);
      expect(
        /^\s*import\s+["']server-only["'];/m.test(content),
        `${rel} must import "server-only"`,
      ).toBe(true);
    }
  });

  it("ensures next.config.ts does not expose GITHUB_TOKEN", () => {
    const nextConfigPath = path.join(REPO_ROOT, "next.config.ts");
    const content = fs.readFileSync(nextConfigPath, "utf8");
    // Strip comments before checking for accidental env exposure
    const stripped = content
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(/\bGITHUB_TOKEN\b/.test(stripped)).toBe(false);
    expect(/\bNEXT_PUBLIC_/.test(stripped)).toBe(false);
  });
});
