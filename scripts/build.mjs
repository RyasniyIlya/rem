import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parse, parseFragment, serialize, serializeOuter } from 'parse5';

const source = parse(await readFile('index.html', 'utf8'));
const origin = 'https://rem-inky.vercel.app';
const languages = {
  en: ['Portfolio', 'What the project delivers', 'My role and decisions', 'Example in practice', 'How it works', 'Technology stack', 'Development principles', 'Other projects', 'Contact'],
  pl: ['Portfolio', 'Co daje projekt', 'Moja rola i decyzje', 'Przykład użycia', 'Jak to działa', 'Technologie', 'Zasady tworzenia oprogramowania', 'Inne projekty', 'Kontakt'],
  uk: ['Портфоліо', 'Що дає проєкт', 'Моя роль і рішення', 'Приклад використання', 'Як це працює', 'Технологічний стек', 'Принципи розробки', 'Інші проєкти', 'Контакти']
};

function* descendants(node) {
  for (const child of node.childNodes ?? []) {
    yield child;
    yield* descendants(child);
  }
}

const nodes = (node, predicate) => [...descendants(node)].filter(predicate);
const attr = (node, name) => node.attrs?.find(attribute => attribute.name === name)?.value;
const hasClass = (node, name) => attr(node, 'class')?.split(/\s+/).includes(name);
const plainText = node => nodes(node, child => child.nodeName === '#text').map(child => child.value).join('');
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const pathFor = (project, lang) => (lang === 'en' ? '' : `/${lang}`) + project.path;
const alternates = (project) => Object.keys(languages).map(lang =>
  `<link rel="alternate" hreflang="${lang}" href="${origin}${pathFor(project, lang)}">`
).join('\n');

function localized(node, lang) {
  return attr(node, `data-${lang}`) ?? serialize(node);
}

function copy(project, slot, lang) {
  return attr(project.get(node => attr(node, `data-project-${slot}`) !== undefined), `data-${lang}`);
}

function properties(project, lang) {
  const list = project.get(node => hasClass(node, 'spec') && attr(node, 'hidden') === undefined);
  return nodes(list, node => node.tagName === 'dt' || node.tagName === 'dd')
    .map(node => `<${node.tagName}>${localized(node, lang)}</${node.tagName}>`).join('');
}

const projects = nodes(source, node => node.tagName === 'article' && hasClass(node, 'order')).map(article => {
  const get = predicate => nodes(article, predicate)[0];
  return {
    get,
    name: plainText(get(node => node.tagName === 'h3')),
    path: attr(get(node => hasClass(node, 'case-link')), 'href')
  };
});

if (!projects.length || new Set(projects.map(project => project.path)).size !== projects.length ||
    projects.some(project => !/^\/projects\/[a-z0-9-]+\.html$/.test(project.path))) {
  throw new Error('Every project needs a unique static case URL.');
}

for (const image of nodes(source, node => node.tagName === 'img')) {
  const png = await readFile(attr(image, 'src'));
  image.attrs.push({ name: 'width', value: String(png.readUInt32BE(16)) });
  image.attrs.push({ name: 'height', value: String(png.readUInt32BE(20)) });
}

function renderCase(project, lang) {
  const [portfolio, delivers, role, example, implementation, stack, principles, related, contact] = languages[lang];
  const title = `${project.name} — ${lang === 'en' ? 'Case Study' : lang === 'pl' ? 'Opis projektu' : 'Кейс'} | Ilya Ryasniy`;
  const url = origin + pathFor(project, lang);
  const description = plainText(parseFragment(copy(project, 'freelance', lang)));
  const principleTemplate = project.get(node => attr(node, 'data-project-principles') !== undefined);
  const practices = nodes(principleTemplate.content, node => node.tagName === 'p')
    .map(node => `<p>${localized(node, lang)}</p>`).join('\n');
  const image = project.get(node => node.tagName === 'img');
  const screenshot = image
    ? `<img class="case-shot" src="${escape(attr(image, 'src').slice(1))}" alt="${escape(attr(image, 'alt'))}" width="${attr(image, 'width')}" height="${attr(image, 'height')}" loading="lazy" decoding="async">`
    : '';
  const links = project.get(node => hasClass(node, 'links'));
  const externalLinks = links ? nodes(links, node => node.tagName === 'a')
    .map(node => `<a href="${escape(attr(node, 'href'))}">${localized(node, lang)}</a>`).join(' · ') : '';
  const status = project.get(node => hasClass(node, 'order-state'));
  const socialImage = origin + (image ? attr(image, 'src').slice(1) : '/assets/og.png');
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: project.name,
    description,
    inLanguage: lang,
    mainEntityOfPage: url,
    image: socialImage,
    author: { '@type': 'Person', name: 'Ilya Ryasniy', url: origin + '/' }
  };

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${url}">
  ${alternates(project)}
  <link rel="alternate" hreflang="x-default" href="${origin}${project.path}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${escape(socialImage)}">
  <meta property="og:image:alt" content="${escape(image ? attr(image, 'alt') : 'Ilya Ryasniy, Fullstack Developer')}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/assets/favicon.png" type="image/png" sizes="96x96">
  <link rel="stylesheet" href="/assets/case-study.css">
  <script type="application/ld+json">${JSON.stringify(article).replaceAll('<', '\\u003c')}</script>
</head>
<body>
  <header><div class="case-shell case-top">
    <a href="/#work">Ilya Ryasniy · ${portfolio}</a>
    <nav class="case-languages">${Object.keys(languages).map(key =>
      `<a href="${pathFor(project, key)}" lang="${key}" hreflang="${key}"${key === lang ? ' aria-current="page"' : ''}>${key.toUpperCase()}</a>`).join(' ')}</nav>
  </div></header>
  <main class="case-shell">
    <article>
      ${status ? `<p class="case-status">${localized(status, lang)}</p>` : ''}
      <h1>${escape(project.name)}</h1>
      <p class="case-lead">${copy(project, 'freelance', lang)}</p>
      <dl>${properties(project, lang)}</dl>
      ${screenshot}
      <section><h2>${role}</h2><p>${copy(project, 'hire', lang)}</p></section>
      <section><h2>${example}</h2><p>${copy(project, 'scenario', lang)}</p></section>
      <section><h2>${implementation}</h2><p>${copy(project, 'implementation', lang)}</p><p>${copy(project, 'methods', lang)}</p></section>
      <section><h2>${stack}</h2>${serializeOuter(project.get(node => hasClass(node, 'chips')))}<h3>${principles}</h3>${practices}</section>
      ${externalLinks ? `<p>${externalLinks}</p>` : ''}
    </article>
    <section><h2>${related}</h2><ul>${projects.filter(item => item !== project).map(item =>
      `<li><a href="${pathFor(item, lang)}">${escape(item.name)}</a></li>`).join('')}</ul></section>
  </main>
  <footer class="case-shell"><a href="/#contact">${contact}</a></footer>
</body>
</html>
`;
}

await mkdir('dist', { recursive: true });
await cp('assets', 'dist/assets', { recursive: true });
await cp('robots.txt', 'dist/robots.txt');
await writeFile('dist/index.html', serialize(source));

const urls = [origin + '/'];
for (const project of projects) {
  for (const lang of Object.keys(languages)) {
    const path = pathFor(project, lang);
    const output = join('dist', path.slice(1));
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, renderCase(project, lang));
    urls.push(origin + path);
  }
}

await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url><loc>${url}</loc></url>`).join('\n')}
</urlset>
`);
console.log(`Built ${urls.length} indexable pages and sitemap in dist/.`);
