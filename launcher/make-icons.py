# Собирает шрифт иконок app/css/icons.woff2 для систем без Segoe Fluent Icons (iPhone, Android, macOS).
# Глифы - Fluent UI System Icons (Microsoft, лицензия MIT) из пакета @fluentui/svg-icons,
# разложенные по тем же кодам, что и в Segoe Fluent Icons. На Windows по-прежнему рисует системный шрифт.
#
#   pip install fonttools brotli
#   python launcher/make-icons.py
import pathlib, re, sys, tempfile, urllib.request

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import SVGPath

VER = "1.1.347"  # версия @fluentui/svg-icons
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "css" / "icons.woff2"
UPM = 2048

# код Segoe -> имя иконки Fluent (":filled" - залитый вариант).
# Сами коды берутся из исходников приложения (used_codepoints); здесь только имена Fluent для них.
MAP = {
    0xE700: "line_horizontal_3", 0xE706: "weather_sunny", 0xE708: "weather_moon", 0xE70D: "chevron_down",
    0xE70E: "chevron_up", 0xE70F: "edit", 0xE710: "add", 0xE711: "dismiss", 0xE712: "more_horizontal",
    0xE713: "settings", 0xE714: "video", 0xE716: "people", 0xE719: "gift", 0xE71B: "link", 0xE71C: "filter",
    0xE721: "search", 0xE722: "camera", 0xE72A: "arrow_right", 0xE72B: "arrow_left", 0xE72C: "arrow_clockwise",
    0xE72E: "lock_closed", 0xE734: "star", 0xE735: "star:filled", 0xE73E: "checkmark", 0xE74D: "delete",
    0xE753: "cloud", 0xE765: "keyboard", 0xE768: "play", 0xE774: "globe", 0xE790: "color", 0xE7A7: "arrow_undo",
    0xE7B3: "eye", 0xE7BE: "hat_graduation", 0xE7C1: "flag", 0xE7F4: "tv", 0xE7F6: "headphones", 0xE7FC: "games",
    0xE804: "vehicle_car", 0xE805: "person_walking", 0xE80F: "home", 0xE82D: "book_open", 0xE895: "arrow_sync",
    0xE896: "arrow_download", 0xE897: "question_circle", 0xE898: "arrow_upload", 0xE89F: "panel_left_contract",
    0xE8A0: "panel_left_expand", 0xE8AB: "arrow_swap", 0xE8B2: "filmstrip", 0xE8B7: "folder", 0xE8B9: "image",
    0xE8C8: "copy", 0xE8D6: "music_note_2", 0xE8E1: "thumb_like", 0xE8EC: "tag", 0xE8F1: "library",
    0xE8FD: "text_bullet_list_ltr", 0xE909: "earth", 0xE945: "flash", 0xE946: "info", 0xE95E: "heart_pulse",
    0xEA86: "puzzle_piece", 0xEA8C: "person", 0xEB50: "lightbulb", 0xEB51: "heart", 0xEB52: "heart:filled",
    0xEC4A: "top_speed", 0xEC4F: "music_note_1", 0xECAD: "fire", 0xED56: "food_pizza",
}


def used_codepoints() -> set:
    """Все глифы из области U+E000-U+F8FF, которые встречаются в app/ (буквами или как &#xE710; / \\E73E)."""
    out = set()
    for f in list((ROOT / "app" / "js").glob("*.js")) + [ROOT / "app" / "css" / "style.css", ROOT / "app" / "index.html"]:
        t = f.read_text(encoding="utf-8")
        out |= {ord(ch) for ch in re.findall(r"[\ue000-\uf8ff]", t)}
        out |= {int(x, 16) for x in re.findall(r"&#x(E[0-9A-F]{3});|\\(E[0-9A-F]{3})\b", t) for x in x if x}
    return out


def fetch(name: str, cache: pathlib.Path) -> bytes:
    base, _, style = name.partition(":")
    f = cache / f"{base}_20_{style or 'regular'}.svg"
    if not f.exists():
        url = f"https://cdn.jsdelivr.net/npm/@fluentui/svg-icons@{VER}/icons/{f.name}"
        f.write_bytes(urllib.request.urlopen(url, timeout=30).read())
    return f.read_bytes()


def glyph(svg: bytes):
    tt = TTGlyphPen(None)
    s = UPM / 20  # иконки нарисованы в квадрате 20×20 и занимают весь em, как в Segoe
    # SVG: ось y вниз; шрифт: вверх. После отражения контуры разворачиваем обратно
    pen = TransformPen(Cu2QuPen(ReverseContourPen(tt), max_err=1, reverse_direction=False), (s, 0, 0, -s, 0, UPM))
    SVGPath.fromstring(svg).draw(pen)
    return tt.glyph()


def main():
    missing = sorted(used_codepoints() - set(MAP))
    if missing:
        sys.exit("Нет имени Fluent для глифов: " + ", ".join(f"U+{cp:04X}" for cp in missing) + " - добавьте их в MAP")
    cache = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / f"fluent-svg-{VER}"
    cache.mkdir(parents=True, exist_ok=True)
    names = {cp: f"uni{cp:04X}" for cp in sorted(MAP)}
    order = [".notdef"] + list(names.values())
    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    glyphs.update({n: glyph(fetch(MAP[cp], cache)) for cp, n in names.items()})

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(names)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({n: (UPM, 0) for n in order})
    fb.setupHorizontalHeader(ascent=UPM, descent=0)
    fb.setupNameTable({"familyName": "ETL Icons", "styleName": "Regular",
                       "copyright": "Fluent UI System Icons (c) Microsoft Corporation, MIT License"})
    fb.setupOS2(sTypoAscender=UPM, sTypoDescender=0, sTypoLineGap=0, usWinAscent=UPM, usWinDescent=0)
    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(OUT)
    print(f"{OUT} ({OUT.stat().st_size // 1024} KB, {len(MAP)} glyphs)")


if __name__ == "__main__":
    main()
