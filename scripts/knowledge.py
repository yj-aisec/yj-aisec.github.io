#!/usr/bin/python3
"""Local knowledge commands. Runtime state and credentials stay outside Website."""
import argparse, datetime, fcntl, hashlib, http.server, json, os, pathlib, shutil, socketserver, subprocess, sys, tarfile, tempfile, threading, webbrowser
ROOT=pathlib.Path(os.environ.get('KNOWLEDGE_ROOT',str(pathlib.Path.home()/'Knowledge'))).resolve()
TOOLS=ROOT/'Tools'; SITE=ROOT/'Website'; VAULT=ROOT/'Vault'; STATE=TOOLS/'state'; STATE.mkdir(parents=True,exist_ok=True)
CONFIG=json.loads((TOOLS/'config.json').read_text())
NODE=CONFIG['node']; GH=str(TOOLS/'bin/gh')
ENV={**os.environ,'PATH':str(pathlib.Path(NODE).parent)+os.pathsep+str(TOOLS/'bin')+os.pathsep+os.environ.get('PATH','')}

def git_env():
    env=ENV.copy()
    token=TOOLS/'private/github.token'
    if token.exists():
        if token.stat().st_mode & 0o077:raise RuntimeError('GitHub 토큰 파일 권한을 600으로 설정하세요.')
        env['GH_TOKEN']=token.read_text().strip()
    return env

def run(args,**kwargs):
    return subprocess.run([str(a) for a in args],check=True,env=ENV,**kwargs)
def now():return datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
def backup():
    dest=ROOT/'Backups'/f'vault-{now()}.tar.gz'
    with tarfile.open(dest,'x:gz') as archive:archive.add(VAULT,arcname='Vault',recursive=True)
    with tarfile.open(dest) as archive:assert len(archive.getmembers())>0
    dest.with_suffix(dest.suffix+'.sha256').write_text(hashlib.sha256(dest.read_bytes()).hexdigest()+'\n')
    print('백업 완료',dest);return dest

def rclone(args,**kwargs):return run(['rclone','--config',TOOLS/'private/rclone.conf',*args,'--contimeout','15s','--timeout','45s','--retries','1'],**kwargs)
def sync(initial=False,prefer=None,dry=False):
    if (STATE/'sync-paused').exists():raise RuntimeError('동기화 일시 정지 상태입니다. knowledge-sync-resume을 실행하세요.')
    remote=CONFIG['remote']
    remote_backup=CONFIG['remote_backup']
    work=STATE/'bisync';work.mkdir(exist_ok=True)
    stamp=now();log=STATE/f'sync-{stamp}.log'
    initialized=STATE/'sync-initialized'
    if initial:
        if initialized.exists():raise RuntimeError('이미 초기화되었습니다. 자동 resync는 허용하지 않습니다.')
        if prefer not in ['local','remote']:raise RuntimeError('최초 방향 --prefer local 또는 remote를 명시하세요.')
        backup()
        # Keep a complete remote snapshot before changes, if the target exists.
        exists=rclone(['lsf',remote,'--max-depth','1'],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        remote_files=exists.stdout.decode().strip()
        if remote_files:
            dest=ROOT/'Backups'/f'drive-before-{stamp}';dest.mkdir()
            rclone(['copy',remote,dest])

    elif not initialized.exists():raise RuntimeError('동기화 초기화가 필요합니다. knowledge-sync-init을 사용하세요.')
    args=['bisync',VAULT,remote,'--workdir',work,'--filters-file',TOOLS/'sync-filter.txt','--check-access','--check-filename','RCLONE_TEST','--conflict-resolve','none','--conflict-loser','num','--conflict-suffix','conflict-'+CONFIG['device'],'--max-delete','10','--backup-dir1',ROOT/'Backups'/'sync-overwrites'/stamp,'--backup-dir2',remote_backup+'/'+CONFIG['device']+'/'+stamp,'--check-sync','true','--resilient','--recover','--verbose']
    if initial:args+=['--resync-mode','path1' if prefer=='local' else 'path2']
    # The initial invocation always previews changes before applying them.
    if initial:
        preview_args=[a for a in args if a != '--check-access']
        rclone([*preview_args,'--dry-run'])
        if dry:return
        if input('초기 동기화의 위 변경 사항을 적용하려면 SYNC 입력: ')!='SYNC':raise RuntimeError('초기 동기화 취소')
        (VAULT/'RCLONE_TEST').write_text('knowledge-sync-access-check\n')
        rclone(['copyto',VAULT/'RCLONE_TEST',remote+'/RCLONE_TEST'])
    elif dry:args+=['--dry-run']
    try:
        with log.open('w') as stream:rclone(args,stdout=stream,stderr=subprocess.STDOUT)
    except subprocess.CalledProcessError:
        (STATE/'sync-status.json').write_text(json.dumps({'ok':False,'time':stamp,'log':str(log)}))
        raise RuntimeError('동기화 실패. 원본과 충돌 사본을 보존했습니다. 로그 '+str(log))
    if initial and not dry:initialized.write_text(json.dumps({'remote':remote,'device':CONFIG['device']}))
    if not dry:(STATE/'sync-status.json').write_text(json.dumps({'ok':True,'time':stamp,'log':str(log)}))
    print('동기화 검증 완료',log)

def exporter(action):run([NODE,TOOLS/'publish.mjs',action,ROOT])
def build():
    exporter('verify')
    run([NODE,SITE/'quartz/bootstrap-cli.mjs','build'],cwd=SITE)
    exporter('scan-build')
    run([NODE,SITE/'scripts/verify-public.mjs','--built'],cwd=SITE)

def publish():
    exporter('status')
    if input('공개 후보를 로컬 Website에 반영하려면 PREPARE 입력: ')!='PREPARE':raise RuntimeError('취소')
    exporter('extract');build()
    run(['git','diff','--stat'],cwd=SITE)
    run(['git','diff','--','content','publish-manifest.json'],cwd=SITE)
    # Only the manifest and public site files can be staged. No Vault or Tools path is accepted.
    remote=subprocess.run(['git','remote','get-url','origin'],cwd=SITE,capture_output=True,text=True)
    target=remote.stdout.strip()
    if remote.returncode or not target:raise RuntimeError('공개 전용 원격 저장소가 아직 설정되지 않았습니다.')
    if 'jackyzha0/quartz' in target:raise RuntimeError('Quartz upstream 저장소로의 push 차단')
    print('외부 공개 대상',target)
    if input('검토한 파일을 Commit·Push하여 공개하려면 PUBLISH 입력: ')!='PUBLISH':raise RuntimeError('공개 취소')
    if not (STATE/'repository-approved').exists():raise RuntimeError('최초 공개 저장소 승인 기록이 필요합니다.')
    exporter('assert-current')
    exporter('verify')
    run(['git','add','--','content','publish-manifest.json'],cwd=SITE)
    pending=subprocess.run(['git','diff','--cached','--quiet'],cwd=SITE)
    if pending.returncode==0:print('발행할 변경 사항이 없습니다.');return
    staged=subprocess.check_output(['git','diff','--cached','--name-only'],cwd=SITE,text=True).splitlines()
    if any(not (name.startswith('content/') or name=='publish-manifest.json') for name in staged):raise RuntimeError('발행 범위 밖의 스테이지 파일이 있습니다. 직접 검토하세요.')
    run(['git','commit','-m','Publish approved knowledge notes'],cwd=SITE)
    subprocess.run(['git','push','origin','HEAD:main'],cwd=SITE,env=git_env(),check=True)
    print('Push 완료. knowledge-status에서 배포 상태를 확인하세요.')

def preview(no_browser=False):
    exporter('status');exporter('extract');build()
    if no_browser:return
    print('미리보기 http://127.0.0.1:8080 · 종료 Ctrl+C')
    handler=lambda *args,**kwargs:http.server.SimpleHTTPRequestHandler(*args,directory=str(SITE/'public'),**kwargs)
    with socketserver.TCPServer(('127.0.0.1',8080),handler) as server:
        webbrowser.open('http://127.0.0.1:8080');server.serve_forever()

def status():
    exporter('status')
    for name in ['sync-status.json','sync-initialized']:
        print(name, (STATE/name).read_text() if (STATE/name).exists() else '설정 전')
    print('동기화 일시 정지', (STATE/'sync-paused').exists())
    run(['git','status','--short'],cwd=SITE)
    result=subprocess.run([GH,'run','list','--limit','1','--json','status,conclusion,url'],cwd=SITE,env=git_env())
    if result.returncode:print('최신 배포 상태 확인 불가. GitHub 인증·원격 저장소를 확인하세요.')

parser=argparse.ArgumentParser()
parser.add_argument('command',choices=['preview','publish','status','sync','sync-init','sync-status','sync-pause','sync-resume','backup'])
parser.add_argument('--no-browser',action='store_true');parser.add_argument('--dry-run',action='store_true');parser.add_argument('--prefer',choices=['local','remote'])
a=parser.parse_args()
lock=(STATE/('sync.lock' if a.command.startswith('sync') else 'publish.lock')).open('a')
try:
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    if a.command=='backup':backup()
    elif a.command=='sync':sync(dry=a.dry_run)
    elif a.command=='sync-init':sync(initial=True,prefer=a.prefer,dry=a.dry_run)
    elif a.command=='sync-pause':(STATE/'sync-paused').touch();print('동기화 일시 정지')
    elif a.command=='sync-resume':(STATE/'sync-paused').unlink(missing_ok=True);print('동기화 재개')
    elif a.command=='sync-status':print((STATE/'sync-status.json').read_text() if (STATE/'sync-status.json').exists() else '최초 동기화 전')
    elif a.command=='preview':preview(a.no_browser)
    elif a.command=='publish':publish()
    elif a.command=='status':status()
except (Exception,KeyboardInterrupt) as error:
    print('작업 중단 — '+str(error),file=sys.stderr);sys.exit(1)
