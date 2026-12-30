#!/usr/bin/env python3
"""Put each mock together as one file: python3 build.py FONT_FOLDER"""
import base64, pathlib, re, sys
here = pathlib.Path(__file__).parent; fonts = pathlib.Path(sys.argv[1])
for name in [n for n in ("a-the-bill", "b-the-chart", "c-fight-night", "d-fcon", "f-fcon-field") if (here / f"{n}.html").exists()]:
    src = (here / f"{name}.html").read_text()
    def face(m):
        fam, file, weight, style = m[1], m[2], m[3], m[4]
        data = base64.b64encode((fonts / f"{file}-{weight}-{style}.woff2").read_bytes()).decode()
        return f'@font-face{{font-family:"{fam}";font-weight:{weight};font-style:{style};src:url(data:font/woff2;base64,{data}) format("woff2")}}'
    src = re.sub(r'@font "([^"]+)" (\S+) (\d+) (\w+);', face, src)
    src = src.replace("/*COMMON.CSS*/", (here / "common.css").read_text()).replace("/*FCON.JS*/", (here / "fcon.js").read_text()).replace("/*COMMON.JS*/", (here / "common.js").read_text())
    (here.parent / f"{name}.html").write_text(src); print(name, len(src))
    if name == "d-fcon":
        big = src.replace("const BIG=false;", "const BIG=true;"); assert big != src
        (here.parent / "e-fcon-health.html").write_text(big)
