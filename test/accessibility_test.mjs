import assert from "node:assert/strict";
import { renderMarkdown } from "../scripts/build.mjs";

Deno.test("a linked heading has one fragment target and one native link", () => {
  const html = renderMarkdown(
    '## [配置](https://example.org/) <a id="setup"></a>\n\n## Setup',
  );
  assert.equal(html.match(/id="setup"/g)?.length, 1);
  assert.match(
    html,
    /<h2 id="setup"><a href="https:\/\/example.org\/">配置<\/a><\/h2>/,
  );
  assert.match(html, /id="setup-2"/);
});

Deno.test("footnote links use visible numbers and distinguish repeated references", () => {
  const html = renderMarkdown(
    "甲[^7]，乙[^中文]，丙[^7]。\n\n[^中文]: 说明乙\n[^7]: 说明甲",
  );
  assert.doesNotMatch(html, /<sup><a [^>]*data-footnote-ref/);
  assert.match(html, /aria-label="脚注1">1<\/a>/);
  assert.match(html, /aria-label="返回脚注1的第1次引用处"/);
  assert.match(html, /aria-label="返回脚注1的第2次引用处"/);
  assert.match(html, /aria-label="返回脚注2的引用处"/);
  for (const [, hash] of html.matchAll(/href="#([^"]+)"/g)) {
    assert(html.includes(`id="${decodeURIComponent(hash)}"`));
  }
});

Deno.test("tables and task lists retain native semantics", () => {
  const html = renderMarkdown("|列名|\n|---|\n|值|\n\n- [x] **已完成**");
  assert.match(html, /<th scope="col">列名<\/th>/);
  assert.match(
    html,
    /<label><input [^>]*type="checkbox"> <strong>已完成<\/strong><\/label>/,
  );
});

Deno.test("skip links work without scripts or a canonical URL", async () => {
  const html = await Deno.readTextFile(
    new URL("../out/index.html", import.meta.url),
  );
  assert.match(html, /<a class="skip-link" href="#wiki-content">跳到正文<\/a>/);
  assert.match(html, /<main id="wiki-content" tabindex="-1"/);
});
