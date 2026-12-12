import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const stylesDir = join(root, 'src', 'styles');
const componentStylesDir = join(root, '..', 'ottimo-split', 'components', 'src', 'styles');
const mainPath = join(root, 'src', 'main.tsx');

const expectedStyles = [
  'tokens',
  'base',
  'shell',
  'shared',
  'public-site',
  'components',
  'recommendations',
  'dashboard',
  'platform-pages',
  'lead-home',
  'public-refresh',
  'public-services',
  'audit',
  'standards',
  'performance-metrics',
  'onboarding',
  'site',
  'quality',
  'forms',
  'feedback',
  'navigation',
  'data',
];

const retiredStyles = ['global.css', 'platform.css', 'overrides.css', 'menu-overrides.css'];
const authoritativePrimitives = new Map([
  ['.btn', 'components/shared-components.css'],
  ['.card', 'components/shared-components.css'],
  ['.eyebrow', 'components/shared-components.css'],
  ['.muted', 'components/shared-components.css'],
  ['.section-head', 'components/shared-components.css'],
]);
const maxImportant = 4;
const allowedPrimitiveExtensions = new Map([['.btn', new Set(['components/base.css'])]]);
const allowedDuplicateSelectors = new Map([
  ['*', new Set(['components/base.css', 'quality.css'])],
  ['*::before', new Set(['components/base.css', 'quality.css'])],
  ['*::after', new Set(['components/base.css', 'quality.css'])],
  ['input', new Set(['components/base.css', 'components/shared-components.css'])],
  ['select', new Set(['components/base.css', 'components/shared-components.css'])],
  ['textarea', new Set(['components/base.css', 'components/shared-components.css'])],
  ['.btn', new Set(['components/base.css', 'components/shared-components.css'])],
  ['.site-header .brand', new Set(['components/base.css', 'shell.css'])],
  ['.progress span', new Set(['components/base.css', 'components/components.css'])],
  // components 0.3.0 defines .page-heading in both layers (site-layer pin bump).
  ['.page-heading', new Set(['components/components.css', 'components/shared-components.css'])],
]);

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

function splitTopLevelSelectors(selectorList) {
  const parts = [];
  let start = 0;
  let depth = 0;

  for (let index = 0; index < selectorList.length; index += 1) {
    const char = selectorList[index];
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      parts.push(selectorList.slice(start, index).trim());
      start = index + 1;
    }
  }

  parts.push(selectorList.slice(start).trim());
  return parts.filter(Boolean);
}

function normaliseSelector(selector) {
  return selector.replace(/\s+/g, ' ').replace(/\s*,\s*/g, ',').trim();
}

function selectors(source) {
  const clean = stripComments(source);
  return [...clean.matchAll(/([^{}]+)\{/g)]
    .map(match => match[1].trim())
    .filter(selector => selector && !selector.startsWith('@') && !/^(from|to|\d+%)$/.test(selector))
    .flatMap(splitTopLevelSelectors)
    .filter(Boolean)
    .map(normaliseSelector);
}

function metrics(source) {
  const clean = stripComments(source);
  return {
    bytes: source.length,
    rules: selectors(source).length,
    mediaQueries: (clean.match(/@media\b/g) ?? []).length,
    important: (clean.match(/!important\b/g) ?? []).length,
  };
}

const main = readFileSync(mainPath, 'utf8');
const imports = [...main.matchAll(/import ['"](?:\.\/styles\/([^'"]+)|@ottimo\/components\/(tokens|base|shared|components|forms|feedback|navigation|data|site))['"];?/g)]
  .map(match => match[1]?.replace(/\.css$/, '') ?? ({
      tokens: 'tokens',
      base: 'base',
      shared: 'shared',
      components: 'components',
      forms: 'forms',
      feedback: 'feedback',
      navigation: 'navigation',
      data: 'data',
      site: 'site',
    }[match[2]]));
const failures = [];

if (JSON.stringify(imports) !== JSON.stringify(expectedStyles)) {
  failures.push(`src/main.tsx stylesheet order changed. Expected: ${expectedStyles.join(', ')}; found: ${imports.join(', ')}`);
}

for (const file of retiredStyles) {
  if (existsSync(join(stylesDir, file))) failures.push(`Retired stylesheet still exists: src/styles/${file}`);
}

const appFiles = readdirSync(stylesDir).filter(file => file.endsWith('.css')).sort();
// Only stylesheets the app actually imports (main.tsx contract above):
// components also ships scope.css/full.css/index.css for standalone
// consumers, whose scoped duplicates are intentional there.
const importedComponentStyles = new Set(['tokens.css', 'base.css', 'shared-components.css', 'components.css', 'forms.css', 'feedback.css', 'navigation.css', 'data.css', 'site.css']);
const componentFiles = readdirSync(componentStylesDir)
  .filter(file => importedComponentStyles.has(file))
  .map(file => `components/${file}`);
const files = [...appFiles, ...componentFiles].sort();
const owners = new Map();
const duplicateOwners = new Map();
let total = { bytes: 0, rules: 0, mediaQueries: 0, important: 0 };

for (const file of files) {
  const source = readFileSync(
    file.startsWith('components/')
      ? join(componentStylesDir, file.slice('components/'.length))
      : join(stylesDir, file),
    'utf8',
  );
  const current = metrics(source);
  total = {
    bytes: total.bytes + current.bytes,
    rules: total.rules + current.rules,
    mediaQueries: total.mediaQueries + current.mediaQueries,
    important: total.important + current.important,
  };

  for (const selector of selectors(source)) {
    if (authoritativePrimitives.has(selector)) {
      const owner = owners.get(selector) ?? [];
      owner.push(file);
      owners.set(selector, owner);
    }

    const duplicates = duplicateOwners.get(selector) ?? [];
    duplicates.push(file);
    duplicateOwners.set(selector, duplicates);
  }
}

for (const [selector, ownerFiles] of owners) {
  const unique = [...new Set(ownerFiles)];
  const expected = authoritativePrimitives.get(selector);
  const allowed = allowedPrimitiveExtensions.get(selector) ?? new Set();
  const unexpected = unique.filter(file => file !== expected && !allowed.has(file));
  if (unique.includes(expected) && unexpected.length === 0) continue;
  failures.push(`Authoritative primitive ${selector} is defined outside ${expected}: ${unique.join(', ')}`);
}

for (const [selector, ownerFiles] of duplicateOwners) {
  const unique = new Set(ownerFiles);
  if (unique.size < 2) continue;
  const allowed = allowedDuplicateSelectors.get(selector);
  if (!allowed || unique.size !== allowed.size || [...unique].some(file => !allowed.has(file))) {
    failures.push(`Duplicate selector ${selector} is defined across: ${[...unique].join(', ')}`);
  }
}

if (total.important > maxImportant) {
  failures.push(`!important budget exceeded: ${total.important} declarations (maximum ${maxImportant})`);
}

console.log('CSS architecture inventory');
console.log(JSON.stringify({ files: files.length, ...total }, null, 2));
console.log('Authoritative primitives');
for (const [selector, owner] of authoritativePrimitives) console.log(`- ${selector} -> ${owner}`);

if (failures.length) {
  console.error('CSS architecture checks failed:');
  failures.forEach(failure => console.error(`- ${failure}`));
  process.exit(1);
}

console.log('CSS architecture checks passed.');
