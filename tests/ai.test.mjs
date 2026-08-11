import test from "node:test";
import assert from "node:assert/strict";
import {
  deepSeekIssue,
  deepSeekOutputBudget,
  parseJsonText,
  validateStructuredValue
} from "../ai.js";

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["score", "items"],
  properties: {
    score: { type: "integer", minimum: 0, maximum: 100 },
    items: {
      type: "array",
      minItems: 1,
      maxItems: 2,
      items: { type: "string", maxLength: 10 }
    }
  }
};

test("能解析 DeepSeek 偶发返回的 JSON 代码围栏", () => {
  assert.deepEqual(parseJsonText("```json\n{\"score\":80,\"items\":[\"证据\"]}\n```"), {
    score: 80,
    items: ["证据"]
  });
});

test("本地结构校验会拦截缺字段、越界和额外字段", () => {
  const errors = validateStructuredValue({ score: 120, extra: true }, schema);
  assert.ok(errors.some(error => error.includes("items")));
  assert.ok(errors.some(error => error.includes("extra")));
  assert.ok(errors.some(error => error.includes("100")));
});

test("DeepSeek 结构化输出默认保留 6000 token，重试时自动扩容", () => {
  assert.equal(deepSeekOutputBudget(2200, 0, false), 6000);
  assert.equal(deepSeekOutputBudget(6000, 0, true), 8000);
  assert.equal(deepSeekOutputBudget(6000, 1, false), 12000);
});

test("DeepSeek 截断和思考占满额度会显示明确原因", () => {
  assert.match(deepSeekIssue({ choices: [{ finish_reason: "length", message: {} }] }, "{", "错误"), /截断/);
  assert.match(deepSeekIssue({ choices: [{ finish_reason: "stop", message: { reasoning_content: "思考" } }] }, "", "返回内容为空"), /思考内容/);
});
