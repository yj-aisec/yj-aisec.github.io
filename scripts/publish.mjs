import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[3] || process.env.KNOWLEDGE_ROOT || path.join(process.env.HOME, 'Knowledge'));
const website = path.join(root, 'Website');
const require = createRequire(path.join(website, 'package.json'));
const YAML = require('yaml');
const { unified } = await import(pathToFileURL(require.resolve('unified')).href);
const { default: markdown } = await import(pathToFileURL(require.resolve('remark-parse')).href);
const parseMarkdown = unified().use(markdown);
const digest = (data) => crypto.createHash('sha256').update(data).digest('hex');
const categories = new Set(['Learning', 'Research', 'Paper Reviews', 'Notes', 'About', 'ML', 'LLM', 'Insight']);
const errors = [];
function fail(message) { throw new Error(message); }
function relativeName(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || path.posix.isAbsolute(value)) fail('허용하지 않는 경로');
  const normalized = path.posix.normalize(value);
  if (normalized === '..' || normalized.startsWith('../') || normalized.startsWith('.git/') || value.split('/').includes('..')) fail('상위 경로 접근 차단');
  return normalized;
}
function walk(dir, prefix = '') {
  const result = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const rel = prefix ? `${prefix}/${name}` : name;
    const stat = fs.lstatSync(path.join(dir, name));
    if (stat.isSymbolicLink()) fail('심볼릭 링크가 포함되어 있습니다. 발행 중단');
    if (stat.isDirectory()) result.push(...walk(path.join(dir, name), rel));
    else if (stat.isFile()) result.push(rel);
    else fail('일반 파일 이외 항목 차단');
  }
  return result;
}
function frontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return { meta: {}, body: text, valid: true };
  try {
    const doc = YAML.parseDocument(match[1], { uniqueKeys: true, schema: 'core' });
    if (doc.errors.length || doc.warnings.length) fail('잘못된 YAML');
    const meta = doc.toJS({ maxAliasCount: 0 });
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) fail('속성은 객체여야 합니다');
    return { meta, body: text.slice(match[0].length), valid: true };
  } catch { return { meta: {}, body: '', valid: false }; }
}
const secretPatterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[A-Za-z0-9_-]{25,}|sk-(?:proj-)?[A-Za-z0-9_-]{20,})\b/,
  /\b(?:access_token|refresh_token|client_secret|api_key|password)\s*[:=]\s*["']?[A-Za-z0-9_\-/+=]{12,}/i,
  /(?:\/home\/|\/Users\/|[A-Za-z]:\\Users\\|file:\/\/|obsidian:\/\/)/,
  /\b(?:PRIVATE_CANARY|SECRET_CANARY)\b/,
];
function scan(text) { if (secretPatterns.some((pattern) => pattern.test(text))) fail('비공개 경로 또는 인증 정보로 의심되는 문자열 차단'); }
function validateMetadata(meta) {
  if (typeof meta.title !== 'string' || !meta.title.trim()) fail('공개 노트 제목 누락');
  if (!categories.has(meta.category)) fail('공개 노트 category 오류');
  if (!['ko','en'].includes(meta.language)) fail('공개 노트 language 오류');
  if (!['concept','paper','experiment','project','question','hypothesis','reflection','note','profile'].includes(meta.type)) fail('공개 노트 type 오류');
  if (!['draft','in-progress','completed'].includes(meta.status)) fail('공개 노트 status 오류');
  if (!Array.isArray(meta.tags) || meta.tags.some((tag) => typeof tag !== 'string')) fail('공개 노트 tags 오류');
  for (const key of ['created','updated']) if (typeof meta[key] !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(meta[key])) fail('공개 노트 날짜 오류');
}
function makePlan() {
  const vault = path.join(root, 'Vault');
  const files = walk(vault);
  const notes = new Map();
  for (const rel of files.filter((name) => name.endsWith('.md'))) {
    const note = frontmatter(fs.readFileSync(path.join(vault, rel), 'utf8'));
    notes.set(rel, { ...note, rel });
  }
  const selected = new Set();
  for (const [rel, note] of notes) {
    if (!note.valid || note.meta.publish !== true) continue;
    if (rel.startsWith('Inbox/')) fail('Inbox 초안은 발행할 수 없습니다. 먼저 정리 폴더로 옮기세요');
    if (note.meta.status !== 'completed') fail('정리 완료(completed) 글만 공개할 수 있습니다');
    if (rel !== 'About.md' && !categories.has(rel.split('/')[0])) fail('공개 섹션 이외의 노트 차단');
    validateMetadata(note.meta);
    selected.add(rel);
  }
  const approvalsFile = path.join(vault, 'Publishing', 'assets.json');
  const approvals = fs.existsSync(approvalsFile) ? JSON.parse(fs.readFileSync(approvalsFile, 'utf8')) : {};
  if (!approvals || Array.isArray(approvals) || typeof approvals !== 'object') fail('첨부파일 승인 목록 오류');
  const assets = new Set();
  function resolveReference(raw, from, embedded = false) {
    let target;
    try { target = decodeURIComponent(raw.trim().replace(/^<|>$/g, '')); } catch { fail('링크 인코딩 오류'); }
    if (/^(?:https?:|mailto:)/i.test(target)) {
      if (embedded) fail('외부 임베딩은 승인된 로컬 첨부파일로 바꾸세요');
      return;
    }
    if (target.startsWith('#')) return;
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) fail('허용하지 않는 링크 스킴');
    target = target.split('#')[0].split('?')[0];
    if (!target) return;
    relativeName(target);
    const candidates = [...new Set([target, path.posix.join(path.posix.dirname(from), target), ...files.filter((name) => path.posix.basename(name) === target || name === `${target}.md` || path.posix.basename(name) === `${target}.md`)])];
    const existing = [...new Set(candidates.flatMap((name) => [name, `${name}.md`]).filter((name) => files.includes(name)))];
    if (existing.length !== 1) fail('누락되었거나 모호한 내부 링크 차단');
    const rel = relativeName(existing[0]);
    if (notes.has(rel)) {
      if (!selected.has(rel)) fail('비공개 노트를 가리키는 링크 또는 임베딩 차단');
      return;
    }
    if (!rel.startsWith('Attachments/')) fail('첨부파일 경로 차단');
    if (!/\.(?:png|jpe?g|gif|webp|pdf)$/i.test(rel)) fail('첨부파일 형식 차단');
    const bytes = fs.readFileSync(path.join(vault, rel));
    if (approvals[rel] !== digest(bytes)) fail('명시적으로 승인되지 않았거나 변경된 첨부파일 차단');
    assets.add(rel);
  }
  const output = new Map();
  for (const rel of selected) {
    const { meta, body } = notes.get(rel);
    scan(body);
    const tree = parseMarkdown.parse(body);
    const ignored = [];
    function visit(node) {
      if (node.type === 'html') fail('HTML 직접 삽입은 공개 파이프라인에서 차단');
      if (['code','inlineCode'].includes(node.type)) ignored.push([node.position.start.offset, node.position.end.offset]);
      if (['link','image','definition'].includes(node.type)) resolveReference(node.url, rel, node.type === 'image');
      if (['linkReference','imageReference'].includes(node.type) && !tree.children.some((child) => child.type === 'definition' && child.identifier === node.identifier)) fail('누락된 참조 링크');
      for (const child of node.children || []) visit(child);
    }
    visit(tree);
    let visible = body;
    for (const [start, end] of ignored.sort((a,b) => b[0]-a[0])) visible = visible.slice(0,start) + ' '.repeat(end-start) + visible.slice(end);
    for (const match of visible.matchAll(/(!?)\[\[([^\]]+)\]\]/g)) resolveReference(match[2].split('|')[0], rel, match[1] === '!');
    if (/!\[[^\]]*\]\[/.test(visible)) fail('참조형 이미지는 직접 이미지 링크로 바꾸세요');
    const safeMeta = Object.fromEntries(['title','category','type','tags','language','status','created','updated'].map((key) => [key,meta[key]]));
    safeMeta.publish = true;
    safeMeta.draft = false;
    scan(JSON.stringify(safeMeta));
    output.set(rel === 'About.md' ? 'about.md' : rel, Buffer.from(`---\n${YAML.stringify(safeMeta)}---\n${body}`));
  }
  for (const rel of assets) output.set(rel, fs.readFileSync(path.join(vault,rel)));
  const settings = JSON.parse(fs.readFileSync(path.join(root,'Tools','site.json'),'utf8'));
  scan(JSON.stringify(settings));
  const sections = [
    { title:'Learning', slug:'learning', description:'Concepts, technical foundations, and implementation takeaways.' },
    { title:'Research', slug:'research', description:'Research problems, methods, experiments, and findings.' },
    { title:'Paper Reviews', slug:'paper-reviews', description:'Summaries and critical notes on papers I read.' },
    { title:'Notes', slug:'notes', description:'Questions, hypotheses, ideas, and short reflections.' },
  ];
  const header = (title, home=false) => `---\ntitle: ${JSON.stringify(title)}\npublish: true\ndraft: false\ncssclasses: [knowledge-landing${home ? ', knowledge-home' : ''}]\n---\n\n`;
  const rows = [...selected].filter((rel)=>rel!=='About.md').map((rel) => notes.get(rel)).sort((a,b) => b.meta.updated.localeCompare(a.meta.updated));
  const sectionFor = ({meta,rel}) => {
    const section = {Learning:'learning',Research:'research','Paper Reviews':'paper-reviews',Notes:'notes'}[rel.split('/')[0]];
    if (section) return section;
    if (meta.type==='paper') return 'paper-reviews';
    return meta.category==='Insight' || ['question','hypothesis','reflection','note'].includes(meta.type) ? 'notes' : 'learning';
  };
  const list = (items) => items.map((n) => `- [${n.meta.title.replace(/[\[\]]/g,'')}](${encodeURI(n.rel.replace(/\.md$/,''))}) · ${n.meta.language} · ${n.meta.updated}`).join('\n');
  const socialInline = Object.entries(settings.links || {}).map(([name,url])=>`[${name}](${url})`).join(' · ');
  const homeAbout = [
    '> [!info] About',
    ...settings.about.split('\n').map((line) => (line ? `> ${line}` : '>')),
    ...(socialInline ? ['>', `> Find me on ${socialInline}.`] : []),
  ].join('\n');
  const cardItem = (s) => {
    const latest = rows.filter((n) => sectionFor(n) === s.slug).slice(0, 2);
    const lines = latest.length
      ? latest.map((n) => `  - [${n.meta.title.replace(/[\[\]]/g,'')}](${encodeURI(n.rel.replace(/\.md$/,''))})`)
      : ['  - *No posts yet.*'];
    return `- **[${s.title}](${s.slug})**\n${lines.join('\n')}`;
  };
  output.set('index.md',Buffer.from(header(settings.title,true)+settings.description+'\n\n'+homeAbout+'\n\n## What\'s Inside\n\n'+sections.map(cardItem).join('\n')+'\n\n## Recent Posts\n\n'+(list(rows.slice(0,10)) || 'No published posts yet.')+'\n'));
  for (const section of sections) {
    const items=rows.filter((n)=>sectionFor(n)===section.slug);
    output.set(`${section.slug}.md`,Buffer.from(header(section.title)+section.description+'\n\n'+(list(items) || 'No published posts yet.')+'\n'));
  }
  const social = Object.entries(settings.links || {}).map(([name,url])=>`- [${name}](${url})`).join('\n');
  if (!selected.has('About.md')) output.set('about.md',Buffer.from(header('About')+settings.about+'\n\n'+social+'\n'));
  // Private paths and titles must not be copied into generated pages or indexes.
  const privateMarkers = [...notes.values()].filter((n) => !selected.has(n.rel) && categories.has(n.rel.split('/')[0])).flatMap((n) => [n.rel, n.meta.title]).filter((s) => typeof s === 'string' && s.length >= 5);
  for (const [rel,bytes] of output) {
    if (!rel.endsWith('.md')) continue;
    const text = bytes.toString();
    if (privateMarkers.some((marker) => text.includes(marker))) fail('비공개 노트 제목 또는 경로가 공개 본문에 나타납니다');
    scan(text);
  }
  const hashes = Object.fromEntries([...output].map(([name,bytes]) => [name,digest(bytes)]));
  return { output, manifest: { version:1, files:hashes }, notes:notes.size, approved:selected.size, private:notes.size-selected.size, privateMarkers };
}
function verify(dir, manifest) {
  const actual=walk(dir);
  if (actual.length !== Object.keys(manifest.files).length) fail('승인 목록과 공개 파일 수 불일치');
  for (const name of actual) {
    if (manifest.files[name] !== digest(fs.readFileSync(path.join(dir,name)))) fail('승인되지 않았거나 변경된 공개 파일 차단');
    if (name.endsWith('.md')) {
      const text=fs.readFileSync(path.join(dir,name),'utf8');scan(text);
      const note=frontmatter(text);
      if (!note.valid || note.meta.publish !== true) fail('공개 frontmatter 검증 실패');
    }
  }
}
const command=process.argv[2];
try {
  if (command==='verify') {
    const manifest=JSON.parse(fs.readFileSync(path.join(website,'publish-manifest.json'),'utf8'));
    verify(path.join(website,'content'),manifest);console.log('PASS 공개 manifest와 파일 해시 검증');
  } else {
    const plan=makePlan();
    if (command==='assert-current') {
      const previous=JSON.parse(fs.readFileSync(path.join(website,'publish-manifest.json'),'utf8'));
      if (JSON.stringify(previous.files)!==JSON.stringify(plan.manifest.files)) fail('미리보기 이후 원본 또는 승인 목록이 바뀌었습니다. 다시 검토하세요');
      console.log('PASS 원본과 검토한 공개 스냅샷 일치');
    } else if (command==='status') {
      let previous={files:{}};
      try { previous=JSON.parse(fs.readFileSync(path.join(website,'publish-manifest.json'),'utf8')); } catch {}
      const changed=[...new Set([...Object.keys(previous.files),...Object.keys(plan.manifest.files)])].filter((name)=>previous.files[name]!==plan.manifest.files[name]);
      console.log(JSON.stringify({ notes:plan.notes, approved:plan.approved, private:plan.private, pending:changed.length, changed },null,2));
    } else if (command==='scan-build') {
      const built=walk(path.join(website,'public'));
      for (const name of built.filter((s)=>/\.(html|json|xml|txt)$/.test(s))) {
        const text=fs.readFileSync(path.join(website,'public',name),'utf8');
        if (plan.privateMarkers.some((marker)=>text.includes(marker))) fail('빌드 결과에 비공개 노트 정보 발견');
        scan(text);
      }
      console.log('PASS HTML·검색·그래프·RSS·Sitemap 유출 검사');
    } else if (command==='extract') {
      const state=path.join(root,'Tools','state');fs.mkdirSync(state,{recursive:true});
      const stage=fs.mkdtempSync(path.join(state,'public-stage-'));
      for(const [name,bytes] of plan.output){const file=path.join(stage,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes);}
      verify(stage,plan.manifest);
      const content=path.join(website,'content');
      if(fs.existsSync(content)) fs.renameSync(content,path.join(state,`content-backup-${crypto.randomUUID()}`));
      fs.renameSync(stage,content);
      fs.writeFileSync(path.join(website,'publish-manifest.json'),JSON.stringify(plan.manifest,null,2)+'\n');
      console.log(JSON.stringify({approved:plan.approved,publicFiles:plan.output.size},null,2));
    } else fail('알 수 없는 명령');
  }
} catch(error){console.error(`발행 중단 — ${error.message}`);process.exit(1);}
