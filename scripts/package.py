from pathlib import Path
import json,zipfile,re,argparse,base64,gzip,hashlib
parser=argparse.ArgumentParser()
parser.add_argument("--target",choices=["preview","store"],default="preview")
store=parser.parse_args().target=="store"
base=Path(__file__).resolve().parents[1]
root=base/'extension'
m=json.loads((root/'manifest.json').read_text('utf8'))
out=base/'dist';out.mkdir(exist_ok=True)
if store:
 out=out/"store";out.mkdir(exist_ok=True)
target=out/f"studymate-{m['version']}.zip"
files=[]
for entry in m['content_scripts']:
 for p in entry['js']: assert (root/p).is_file(),p
with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED) as z:
 for p in sorted(root.rglob('*')):
  if not p.is_file():continue
  relative=p.relative_to(root)
  if any(part.startswith(('studymate-update-backup-','studymate-update-check-')) for part in relative.parts):continue
  assert not p.is_symlink()
  if p.suffix in ('.js','.html','.json'):
   t=p.read_text('utf8')
   assert not re.search(r'BEGIN .*PRIVATE KEY|sk-[\w-]{24,}|daxuesoutijiang\.com|passport\.',t)
  name=relative.as_posix()
  if store and name=='manifest.json':
   managed=json.loads(p.read_text('utf8'))
   managed['permissions'].remove('alarms')
   managed['host_permissions'].remove('https://api.github.com/*')
   managed['host_permissions'].remove('https://raw.githubusercontent.com/*')
   z.writestr(name,json.dumps(managed,ensure_ascii=False,indent=2))
  elif store and name=='updates/installer.js':
   z.writestr(name,'globalThis.StudyUpdateInstaller=null;\n')
  elif store and name=='updates/background.js':
   z.writestr(name,'chrome.runtime.onMessage.addListener((m,s,reply)=>{if(s.id===chrome.runtime.id&&m.study==="update-status")reply({current:chrome.runtime.getManifest().version,development:false,available:false});});\n')
  else: z.write(p,relative)
  if not store:files.append({'path':name,'data':base64.b64encode(p.read_bytes()).decode('ascii')})
 for name in ['LICENSE','PRIVACY.md','THIRD_PARTY_NOTICES.md']:z.write(base/name,name)
 for name in ['USAGE.md','TROUBLESHOOTING.md']:z.write(base/'docs'/name,name)
 if not store:z.writestr('INSTALL.txt',
  '知伴 StudyMate 开发预览版\n\n'
  '1. 将 ZIP 解压到长期保留的文件夹，打开这层文件夹应直接看到 manifest.json。\n'
  '2. Edge 输入 edge://extensions/，Chrome 输入 chrome://extensions/。\n'
  '3. 开启开发者模式，点击加载已解压的扩展程序，选择上述文件夹。\n'
  '4. 保存课程页内容后刷新网页，点击工具栏知伴图标。\n'
  '5. 进入 API 设置，填写自己的 API 地址、密钥及模型。\n'
  '6. 默认 127.0.0.1 指自己的电脑，需自行启动 Magpie 或改用其他兼容服务。\n'
  '7. 先测试文字问答，再使用视频或答题功能，检查自动填答和提交选项。\n'
  '8. 详细步骤见本包的 USAGE.md，常见问题见 TROUBLESHOOTING.md。\n\n'
  '后续更新：侧栏 更多 → 版本与更新。首次选择并授权原安装目录，之后可在知伴中直接检查并安装新版。\n'
  '当前未上架商店，首次安装仍需开发者模式。\n'
  '项目 https://github.com/huanhuan-maker/studymate\n')
print(target)
if not store:
 bundle={'schema':1,'name':m['name'],'version':m['version'],'files':files}
 update=out/f"studymate-{m['version']}-update.json.gz"
 update.write_bytes(gzip.compress(json.dumps(bundle,separators=(',',':'),ensure_ascii=False).encode('utf8'),mtime=0))
 print(update)
 version=m['version']
 release_base=f'https://github.com/huanhuan-maker/studymate/releases/download/v{version}/'
 assets=[{'name':p.name,'state':'uploaded','size':p.stat().st_size,'digest':'sha256:'+hashlib.sha256(p.read_bytes()).hexdigest(),'browser_download_url':release_base+p.name} for p in (target,update)]
 changelog=(base/'CHANGELOG.md').read_text('utf8')
 heading=f'## {version}\n'
 notes=changelog.split(heading,1)[1].split('\n## ',1)[0].strip() if heading in changelog else ''
 (out/'channel.json').write_text(json.dumps({'schema':1,'release':{'tag_name':'v'+version,'draft':False,'prerelease':True,'body':notes,'assets':assets}},ensure_ascii=False,indent=2),encoding='utf8')
