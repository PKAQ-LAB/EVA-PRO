import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// 升级图标依赖时从项目根目录执行 node src/components/IconSelect/generateOutlined.mjs。
const library = createRequire(import.meta.url)('@ant-design/icons');
const names = Object.keys(library)
  .filter((name) => name.endsWith('Outlined'))
  .sort((left, right) => left.localeCompare(right, 'en', { numeric: true }));
const directory = new URL('./outlined/', import.meta.url);
const header = '// 由 generateOutlined.mjs 生成，升级图标库后重新生成。\n';
const groups = ['AB', 'CD', 'EF', 'GHIJKL', 'MNOP', 'QRS', 'TUVWXYZ'];
const entries = [];
mkdirSync(directory, { recursive: true });

// 按名称分组导出，避免打开选择器时为每个图标单独请求脚本。
for (const group of groups) {
  const members = names.filter((name) => group.includes(name[0]));
  const id = group.toLowerCase();
  writeFileSync(
    new URL(`${id}.ts`, directory),
    `${header}export {\n  ${members.join(',\n  ')},\n} from '@ant-design/icons';\n`,
  );
  entries.push(
    `  [\n    '${members.join(' ')}',\n    () => import('./${id}'),\n  ],`,
  );
}
writeFileSync(
  new URL('index.ts', directory),
  `${header}export const outlinedGroups = [\n${entries.join('\n')}\n] as const;\n`,
);
