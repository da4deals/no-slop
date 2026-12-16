const ALLOWED = [
  /^\s*see\s+(docs\/decisions\/[\w./-]+|#\d+|https?:\/\/\S+)\s*$/,
  /^\/\s*<reference\s/,
];

export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "Bans comments in product code, except a bare link to an ADR or an issue.",
    },
    schema: [],
    messages: {
      noComment:
        "Comments are banned: they go stale, cannot be enforced, and justify workarounds. " +
        "If the code is unclear, rewrite it. If you need a 'why', write an ADR in docs/decisions/ and link it: `// see docs/decisions/NNN-x.md`. " +
        "If you want to disable a rule, inline config does nothing — fix the cause.",
    },
  },
  create(context) {
    const source = context.sourceCode ?? context.getSourceCode();
    return {
      Program() {
        for (const comment of source.getAllComments()) {
          if (comment.type === "Shebang") continue;
          if (ALLOWED.some((re) => re.test(comment.value))) continue;
          context.report({ loc: comment.loc, messageId: "noComment" });
        }
      },
    };
  },
};
