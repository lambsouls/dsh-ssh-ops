// scripts/dump-schemas.mjs —— 导出「注册给宿主的」工具参数 schema，供外部校验器验证。
//
// 为什么单独一个脚本：`test-tool-schema.mjs` 里的自检器是本插件自己写的，
// 用它验自己的输出等于「自己批自己的卷」。把 schema 落成 JSON，再交给第三方权威实现
// （python-jsonschema 的 Draft 2020-12 元模式，见 scripts/validate-schemas.py）复核一遍，
// 才能说明「这棵树在**标准**眼里也是合法的」。
//
// 用法：node scripts/dump-schemas.mjs [输出路径]   （缺省写 schemas.json）
import { writeFileSync } from 'node:fs';
import { buildTools } from '../lib/tools.js';
import { toParameterSchema } from '../lib/schema.js';

const out = {};
for (const tool of buildTools({})) out[tool.name] = toParameterSchema(tool.parameters);

const target = process.argv[2] ?? 'schemas.json';
writeFileSync(target, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
console.log(`已导出 ${Object.keys(out).length} 个工具的 schema → ${target}`);
