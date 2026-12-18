from pathlib import Path
import json,zipfile,re,argparse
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
for entry in m['content_scripts']:
 for p in entry['js']: assert (root/p).is_file(),p
with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED) as z:
 for p in sorted(root.rglob('*')):
  if not p.is_file():continue
  assert not p.is_symlink()
  if p.suffix in ('.js','.html','.json'):
   t=p.read_text('utf8')
   assert not re.search(r'BEGIN .*PRIVATE KEY|sk-[\w-]{24,}|daxuesoutijiang\.com|passport\.',t)
  z.write(p,p.relative_to(root))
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
  '当前未上架商店，不能通过本 ZIP 获得免开发者模式安装或商店自动更新。\n'
  '项目 https://github.com/huanhuan-maker/studymate\n')
print(target)
