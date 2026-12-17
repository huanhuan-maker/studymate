from pathlib import Path
import json,zipfile,re
base=Path(__file__).resolve().parents[1]
root=base/'extension'
m=json.loads((root/'manifest.json').read_text('utf8'))
out=base/'dist';out.mkdir(exist_ok=True)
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
print(target)
