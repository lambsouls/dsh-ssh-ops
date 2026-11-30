// scripts/test-tool-schema.mjs —— 工具参数 schema 的回归测试。
//
// 起因（2026-11-30）：ssh_server_profile_save 的 `items.properties.title.required = true`
// 被原样写进了请求体，DeepSeek 官方 API 严格校验后**拒收整轮请求**：
//   Invalid schema for function 'ssh_server_profile_save': true is not of type "array"
// 不校验的第三方通道一切正常，所以这个 bug 藏了很久，换官方 API 才暴露。
//
// 这个测试守两件事：
//   ① 注册给宿主的 schema 里，整棵树**没有任何**非数组的 required；
//   ② 嵌套对象的必填项确实被下沉到了**它自己**的 required 数组里（不是被删掉）。
//
// 用法：node scripts/test-tool-schema.mjs   （退出码 0 = 通过）
import { buildTools } from '../lib/tools.js';
import { toParameterSchema, findSchemaProblems } from '../lib/schema.js';

// 只需要工具表，不需要真的凭证库：buildTools 只在 execute 里用 ops。
const tools = buildTools({});
const failures = [];

if (!Array.isArray(tools) || tools.length === 0) failures.push('buildTools 没有返回任何工具');

const expectedNestedRequired = {
    ssh_server_profile_save: [
        ['traits.items', ['title']],
        ['constraints.items', ['text']],
        ['runbooks.items', ['name']],
        ['timeline.items', ['text']],
    ],
    ssh_server_register: [['apps.items', ['name']]],
};

function dig(schema, path) {
    // 路径从 **properties 之下**写起，省得每条都重复一遍 "properties.properties"。
    let node = schema?.properties;
    for (const step of path.split('.')) node = node?.[step];
    return node;
}

for (const tool of tools) {
    const schema = toParameterSchema(tool.parameters);

    const problems = findSchemaProblems(schema);
    if (problems.length > 0) {
        failures.push(`${tool.name} 的 schema 不合法：${problems.join('；')}`);
    }

    // 顶层 required 必须仍是数组（这是宿主读的形态）。
    if (schema.required !== undefined && !Array.isArray(schema.required)) {
        failures.push(`${tool.name} 顶层 required 不是数组`);
    }

    const expectations = expectedNestedRequired[tool.name];
    if (expectations) {
        for (const [path, want] of expectations) {
            const node = dig(schema, path);
            const got = node?.required;
            if (!node) failures.push(`${tool.name}: 找不到 ${path}`);
            else if (JSON.stringify(got) !== JSON.stringify(want)) {
                failures.push(`${tool.name}: ${path}.required 期望 ${JSON.stringify(want)}，实际 ${JSON.stringify(got)}`);
            }
            // 布尔 required 必须已经搬走，不能在属性里留残余。
            for (const [name, spec] of Object.entries(node?.properties ?? {})) {
                if (spec && typeof spec === 'object' && 'required' in spec && typeof spec.required === 'boolean') {
                    failures.push(`${tool.name}: ${path}.properties.${name} 仍残留布尔 required`);
                }
            }
        }
    }
}

// 负向用例：自检器本身必须能抓到问题，否则它只是让人安心。
const broken = {
    type: 'object',
    properties: {
        list: { type: 'array', items: { type: 'object', properties: { title: { type: 'string', required: true } } } },
    },
};
if (findSchemaProblems(broken).length === 0) failures.push('findSchemaProblems 没能识别出嵌套的布尔 required');
const fixed = toParameterSchema({
    list: { type: 'array', items: { type: 'object', properties: { title: { type: 'string', required: true } } } },
});
if (findSchemaProblems(fixed).length > 0) failures.push('toParameterSchema 修完之后仍然不合法');
if (JSON.stringify(fixed.properties?.list?.items?.required) !== '["title"]') {
    failures.push(`嵌套必填项没有下沉到 items.required：${JSON.stringify(fixed.properties?.list?.items?.required)}`);
}

if (failures.length > 0) {
    console.error(`✖ ${failures.length} 项不通过：`);
    for (const f of failures) console.error(`  · ${f}`);
    console.error('STATUS: FAIL');
    process.exit(1);
}
console.log(`✔ ${tools.length} 个工具的 schema 全部合法；嵌套 required 已正确下沉。`);
console.log('STATUS: OK');
