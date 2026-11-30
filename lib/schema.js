// lib/schema.js —— 把「作者属性表」编译成宿主接受的原始 JSON Schema。
//
// 只有一个职责：把 `required: true` 这种**作者写法**搬进所属对象的 `required` 字符串数组，
// 并且**递归到任意层**（items.properties、嵌套对象都要处理）。
//
// 为什么必须递归（2026-11-30 事故）：
//   老实现只处理最外层，`items.properties.title.required = true` 被原样写进了请求体。
//   JSON Schema 规定 `required` 必须是字符串数组，DeepSeek 官方 API 会严格校验并**拒收整个请求**：
//     Invalid schema for function 'ssh_server_profile_save': true is not of type "array"
//   trae / workbuddy 这类不校验的通道一切正常 —— 于是这个 bug 只在官方通道上暴露，
//   表现为「换成官方 API 就有一批工具用不了」。
//   教训：schema 生成器必须对**整棵 schema 树**自检，不能只看顶层。

/** 递归编译：搬走布尔 required，保留数组 required，其余原样下钻。 */
export function compileSchema(schema) {
    if (Array.isArray(schema)) return schema.map((item) => compileSchema(item));
    if (!schema || typeof schema !== 'object') return schema;

    const out = {};
    const required = new Set();
    for (const [key, value] of Object.entries(schema)) {
        if (key === 'properties' && value && typeof value === 'object' && !Array.isArray(value)) {
            const props = {};
            for (const [name, spec] of Object.entries(value)) {
                if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
                    props[name] = compileSchema(spec);
                    continue;
                }
                const next = { ...spec };
                // 两种形态都接受：布尔（作者写法）与数组（已是 JSON Schema）。布尔一律搬走，不许漏进请求体。
                if (typeof next.required === 'boolean') {
                    const flag = next.required;
                    delete next.required;
                    if (flag) required.add(name);
                }
                props[name] = compileSchema(next);
            }
            out.properties = props;
        } else if (key === 'required') {
            if (Array.isArray(value)) for (const name of value) required.add(name);
        } else {
            out[key] = compileSchema(value);
        }
    }
    if (required.size > 0) out.required = [...required];
    return out;
}

/** 把作者的属性表编译成宿主接受的原始 JSON Schema（等价于 defineTool 的参数编译）。 */
export function toParameterSchema(properties = {}) {
    return compileSchema({ type: 'object', properties: properties ?? {} });
}

/**
 * 自检：遍历整棵 schema 树，找出所有不合法的 `required`。
 * 返回字符串数组，空数组＝这片 schema 各通道都吃得下。测试与启动时都可调用。
 */
export function findSchemaProblems(schema, path = 'root') {
    const problems = [];
    if (Array.isArray(schema)) {
        schema.forEach((item, index) => problems.push(...findSchemaProblems(item, `${path}[${index}]`)));
        return problems;
    }
    if (!schema || typeof schema !== 'object') return problems;

    for (const [key, value] of Object.entries(schema)) {
        const here = `${path}.${key}`;
        if (key === 'required') {
            if (!Array.isArray(value)) problems.push(`${here} 不是数组（${JSON.stringify(value)}）`);
            else if (value.some((name) => typeof name !== 'string')) problems.push(`${here} 含非字符串元素`);
            continue;
        }
        problems.push(...findSchemaProblems(value, here));
    }
    return problems;
}
