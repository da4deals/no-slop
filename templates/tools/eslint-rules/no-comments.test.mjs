import { describe, it } from "node:test";
import { RuleTester } from "eslint";
import rule from "./no-comments.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

new RuleTester().run("no-comments", rule, {
  valid: [
    "const a = 1;",
    "// see docs/decisions/007-sync.md\nconst a = 1;",
    "// see #123\nconst a = 1;",
    "/* see https://example.com/issue/1 */ const a = 1;",
    "#!/usr/bin/env node\nconst a = 1;",
  ],
  invalid: [
    {
      code: "// increment counter\nconst a = 1;",
      errors: [{ messageId: "noComment" }],
    },
    { code: "const a = 1; /* why */", errors: [{ messageId: "noComment" }] },
    {
      code: "// see docs/decisions/007.md because it is hard\nconst a = 1;",
      errors: [{ messageId: "noComment" }],
    },
    {
      code: "// eslint-disable-next-line no-console\nconsole.log(1);",
      errors: [{ messageId: "noComment" }],
    },
    {
      code: "// shortcut(#12): no currency yet\nconst a = 1;",
      errors: [{ messageId: "noComment" }],
    },
  ],
});
