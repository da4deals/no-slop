import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function workspaceDirs(root, pkg) {
  if (!("workspaces" in pkg)) return [];
  const patterns = pkg.workspaces?.packages ?? pkg.workspaces;
  if (!Array.isArray(patterns)) throw new Error("invalid npm workspaces");
  const dirs = new Set();
  for (const pattern of patterns) {
    if (typeof pattern !== "string") throw new Error("expected workspace paths");
    let paths = [""];
    for (const part of pattern.replace(/^\.\//, "").replace(/\/$/, "").split("/")) {
      if (part !== "*" && !/^[a-zA-Z0-9_@-][\w.@-]*$/.test(part)) throw new Error("unsupported workspace pattern " + pattern);
      paths = paths.flatMap((parent) => readdirSync(join(root, parent), { withFileTypes: true })
        .filter((e) => e.name !== "node_modules" && !e.name.startsWith(".") && (part === "*" || e.name === part))
        .map((e) => {
          if (e.isSymbolicLink()) throw new Error("review symlinked workspace " + e.name);
          return e.isDirectory() ? join(parent, e.name) : null;
        }).filter(Boolean));
    }
    const matches = paths.filter((dir) => existsSync(join(root, dir, "package.json")));
    if (!matches.length) throw new Error("no package.json matches workspace " + pattern);
    for (const dir of matches) dirs.add(dir);
  }
  return [...dirs].sort();
}
