"""Create a portable, deterministic ZIP with the site's contents at its root."""

from pathlib import Path
from sys import argv
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

site, destination = map(Path, argv[1:])
with ZipFile(destination, 'w', compression=ZIP_DEFLATED, compresslevel=9) as archive:
    for file in sorted(site.rglob('*')):
        if file.is_file():
            entry = ZipInfo(file.relative_to(site).as_posix())
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, file.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
