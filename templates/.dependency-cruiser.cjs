/** no-slop import rules. */
module.exports = {
  forbidden: [
    {
      name: "features-not-to-app",
      comment:
        "Compose features in src/app/. Pass application dependencies into the feature instead.",
      severity: "error",
      from: { path: "^src/features/" },
      to: { path: "^src/app/" },
    },
    {
      name: "no-cross-feature-imports",
      comment:
        "Features do not import each other. Compose them in src/app/ or move shared code to src/shared/.",
      severity: "error",
      from: { path: "^src/features/([^/]+)/" },
      to: { path: "^src/features/([^/]+)/", pathNot: "^src/features/$1/" },
    },
    {
      name: "only-feature-index-from-app",
      comment: "Outside a feature, import only its index.ts.",
      severity: "error",
      from: { pathNot: "^src/features/" },
      to: {
        path: "^src/features/[^/]+/.+",
        pathNot: "^src/features/[^/]+/index\\.(ts|tsx|js)$",
      },
    },
    {
      name: "shared-not-to-features",
      comment: "shared/ knows nothing about features or app.",
      severity: "error",
      from: { path: "^src/shared/" },
      to: { path: "^src/(features|app)/" },
    },
    {
      name: "platform-is-leaf",
      comment:
        "platform/ talks only to the outside world, never to src above it.",
      severity: "error",
      from: { path: "^src/platform/" },
      to: { path: "^src/(features|app|shared)/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
  },
};
