import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("扩展权限只覆盖 BOSS 直聘、OpenAI 和 DeepSeek API", async () => {
  const manifest = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
  assert.equal(manifest.version, "0.3.3");
  assert.deepEqual(manifest.host_permissions.sort(), [
    "*://*.zhipin.com/*",
    "https://api.openai.com/*",
    "https://api.deepseek.com/*"
  ].sort());
  assert.deepEqual(manifest.content_scripts[0].matches, ["*://*.zhipin.com/*"]);
});

test("安装包所引用的页面、脚本和本地解析组件齐全", async () => {
  const required = [
    "background.js", "content.js", "content.css", "sidepanel.html", "sidepanel.js", "sidepanel.css", "sidepanel-v2.css",
    "library.html", "library.js", "library.css", "provider.css", "core.js", "ai.js", "preview-mock.js",
    "vendor/mammoth.browser.min.js", "vendor/pdf.mjs", "vendor/pdf.worker.mjs",
    "vendor/cmaps/Adobe-GB1-UCS2.bcmap", "vendor/standard_fonts/LiberationSans-Regular.ttf"
  ];
  await Promise.all(required.map(file => access(resolve(root, file))));
  assert.ok(true);
});

test("侧栏和资料库脚本引用的静态控件都存在", async () => {
  for (const name of ["sidepanel", "library"]) {
    const [html, script] = await Promise.all([
      readFile(resolve(root, `${name}.html`), "utf8"),
      readFile(resolve(root, `${name}.js`), "utf8")
    ]);
    const ids = [...script.matchAll(/\$\("#([A-Za-z][\w-]*)"\)/g)].map(match => match[1]);
    const missing = [...new Set(ids)].filter(id => !new RegExp(`id=["']${id}["']`).test(html));
    assert.deepEqual(missing, [], `${name} 缺少控件：${missing.join("、")}`);
  }
});

test("AI v3.3 使用证据化结构、公司速览、DeepSeek JSON 模式和本地校验", async () => {
  const source = [
    await readFile(resolve(root, "ai.js"), "utf8"),
    await readFile(resolve(root, "core.js"), "utf8")
  ].join("\n");
  assert.match(source, /evidence_based_job_match_v3/);
  assert.match(source, /companyOverview/);
  assert.match(source, /公开常识/);
  assert.match(source, /requirements/);
  assert.match(source, /domainMatch/);
  assert.match(source, /explicitGaps/);
  assert.match(source, /response_format/);
  assert.match(source, /json_object/);
  assert.match(source, /validateStructuredValue/);
  assert.match(source, /api\.deepseek\.com/);
  assert.doesNotMatch(source, /localScore/);
});

test("AI 完成后同步顶部评分，并展示页面来源的公司速览", async () => {
  const [panel, content, html] = await Promise.all([
    readFile(resolve(root, "sidepanel.js"), "utf8"),
    readFile(resolve(root, "content.js"), "utf8"),
    readFile(resolve(root, "sidepanel.html"), "utf8")
  ]);
  assert.match(panel, /#score"\)\.textContent = `\$\{ai\.overallScore\} 分`/);
  assert.match(panel, /#scoreCaption"\)\.textContent = "AI 证据评分"/);
  assert.match(panel, /renderCompany/);
  assert.match(panel, /mergeCompanyOverview/);
  assert.match(content, /companyProfile/);
  assert.match(content, /companyBodyContext/);
  assert.match(html, /id="companyCard"/);
  assert.doesNotMatch(html, /id="aiScore"/);
});
