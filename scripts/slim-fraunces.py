#!/usr/bin/env python3
"""Instance the full Fraunces variable font down to what the design uses (pip install fonttools brotli).

  python3 scripts/slim-fraunces.py Fraunces[SOFT,WONK,opsz,wght].woff2 src/fonts/fraunces.woff2

Keeps the optical-size axis and weights 300-700; fixes SOFT=100 and WONK=0 (globals.css sets these on
every heading). Widen the ranges here if the design changes.
"""
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

src, dst = sys.argv[1], sys.argv[2]
font = instancer.instantiateVariableFont(
    TTFont(src), {"SOFT": 100, "WONK": 0, "wght": (300, 700)}, updateFontNames=False
)
font.flavor = "woff2"
font.save(dst)
