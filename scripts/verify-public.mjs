import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import YAML from 'yaml';
const site=process.cwd();
function walk(dir,prefix='') {
  return fs.readdirSync(dir).sort().flatMap((name)=>{
    const rel=prefix?`${prefix}/${name}`:name;
    const stat=fs.lstatSync(path.join(dir,name));
    if(stat.isSymbolicLink())throw Error('Symlinks are forbidden');
    return stat.isDirectory()?walk(path.join(dir,name),rel):[rel];
  });
}
const scan=(text)=>{
  const patterns=[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-(?:proj-)?[A-Za-z0-9_-]{20,})\b/,/(?:\/home\/|\/Users\/|[A-Za-z]:\\Users\\|file:\/\/|obsidian:\/\/)/,/\b(?:PRIVATE_CANARY|SECRET_CANARY)\b/];
  if(patterns.some((p)=>p.test(text)))throw Error('Non-public data detected');
};
try {
 const manifest=JSON.parse(fs.readFileSync('publish-manifest.json','utf8'));
 const names=walk('content');
 if(names.length!==Object.keys(manifest.files).length)throw Error('Manifest mismatch');
 for(const name of names){
  const bytes=fs.readFileSync(path.join('content',name));
  if(manifest.files[name]!==crypto.createHash('sha256').update(bytes).digest('hex'))throw Error('Unapproved content');
  if(name.endsWith('.md')){
   const text=bytes.toString();scan(text);
   const match=text.match(/^---\n([\s\S]*?)\n---\n/);
   if(!match||YAML.parse(match[1]).publish!==true)throw Error('Explicit publish approval missing');
  }else if(!name.startsWith('Attachments/')||!/\.(png|jpe?g|gif|webp|pdf)$/i.test(name))throw Error('Unexpected asset');
 }
 if(process.argv.includes('--built'))for(const name of walk('public').filter((s)=>/\.(html|json|xml|txt)$/.test(s)))scan(fs.readFileSync(path.join('public',name),'utf8'));
 console.log('PASS public-only checks');
}catch(error){console.error(error.message);process.exit(1);}
