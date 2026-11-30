# scripts/validate-schemas.py —— 用权威 JSON Schema 实现验证导出的工具参数 schema。
#
# 用途：`node scripts/test-tool-schema.mjs` 用的是本插件自己的自检器，那是「自己查自己」。
# 这里换一个**第三方权威实现**（python-jsonschema 的 Draft 2020-12 元模式）再验一遍：
# 如果 schema 里有 `required: true` 这种违规写法，元模式校验会直接报错。
#
# 用法：
#   node scripts/dump-schemas.mjs > schemas.json      # 或任意方式导出 { 工具名: schema }
#   python scripts/validate-schemas.py schemas.json
# 退出码：0 = 全部通过；1 = 有 schema 被元模式拒绝；2 = 输入/依赖有问题。
import json
import sys

# Windows 控制台默认 GBK，print 里的 ✔ / ✖ 会抛 UnicodeEncodeError（不是校验失败）。
for stream in (sys.stdout, sys.stderr):
    try:
        stream.reconfigure(encoding='utf-8')
    except (AttributeError, ValueError):
        pass

try:
    import jsonschema
except ModuleNotFoundError:
    print('缺少依赖：pip install jsonschema', file=sys.stderr)
    sys.exit(2)

path = sys.argv[1] if len(sys.argv) > 1 else 'schemas.json'
with open(path, encoding='utf-8') as fh:
    schemas = json.load(fh)

validator = jsonschema.Draft202012Validator
meta = validator.META_SCHEMA
bad = 0
for name, schema in schemas.items():
    errors = sorted(validator(meta).iter_errors(schema), key=lambda e: list(e.path))
    if errors:
        bad += 1
        print(f'✖ {name}')
        for err in errors:
            where = '/'.join(str(p) for p in err.path) or '(root)'
            print(f'    {where}: {err.message}')

if bad:
    print(f'STATUS: FAIL（{bad}/{len(schemas)} 个 schema 不符合 JSON Schema 元模式）')
    sys.exit(1)
print(f'✔ {len(schemas)} 个 schema 全部通过 Draft 2020-12 元模式校验')
print('STATUS: OK')
