"""Package only the standalone SwiftUI project and local test harness."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root=Path(__file__).resolve().parents[1]
out=root/'artifacts'/'Freewing-SwiftUI-source.zip'
out.parent.mkdir(exist_ok=True)
files=[root/x for x in ['.gitignore','README.md','验证记录.md','Freewing.xcodeproj/project.pbxproj',
                        'Freewing.xcodeproj/xcshareddata/xcschemes/Freewing.xcscheme','安装到 iPhone.command',
                        '预览 iPhone 版.command','scripts/package-source.py','scripts/build.sh','scripts/test.sh','scripts/fixture.mjs']]
files.extend([root/'Artwork/headphones.py',root/'Artwork/book.py'])
for name in ['Freewing','Tests','UITests']:
    files.extend((root/name).rglob('*.swift'))
for ext in ('*.png','Contents.json'):
    files.extend((root/'Freewing/Assets.xcassets').rglob(ext))
with ZipFile(out,'w',compression=ZIP_DEFLATED,compresslevel=8) as z:
    for p in sorted(files):
        if p.is_symlink() or not p.is_file(): raise ValueError(p)
        z.write(p,'SwiftUI/'+p.relative_to(root).as_posix())
with ZipFile(out,'r') as z:
    if z.testzip(): raise RuntimeError('Archive verification failed')
print(out.name, len(files), 'files')
