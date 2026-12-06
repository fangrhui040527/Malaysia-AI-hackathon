"""Server wording matches the browser's shared wording, and server-written text has no jargon."""
import re
from pathlib import Path

import pytest

from spine_service.wording import (CONDITION_TITLES, LEVEL_LABELS, MEASUREMENT_NAMES, REGION_NAMES, level_label,
                                   side_word)

JS = (Path(__file__).resolve().parents[1] / "spine_service/static/app/wording.js").read_text(encoding="utf-8")


def js_object(name: str) -> dict[str, str]:
    body = re.search(rf"export const {name} = \{{(.*?)\n?\}};", JS, re.S).group(1)
    return dict(re.findall(r'(\w+): "([^"]*)"', body))


@pytest.mark.parametrize("name,py", [("LEVEL_LABELS", LEVEL_LABELS), ("CONDITION_TITLES", CONDITION_TITLES),
                                     ("REGION_NAMES", REGION_NAMES), ("MEASUREMENT_NAMES", MEASUREMENT_NAMES)])
def test_python_and_browser_use_the_same_words(name, py):
    assert js_object(name) == py


@pytest.mark.parametrize("level,label", [("normal", "Within typical range"), ("low", "Within typical range"),
                                         ("watch", "Worth monitoring"), ("possible", "Worth monitoring"),
                                         ("check", "Check-up recommended"), ("likely", "Check-up recommended"),
                                         ("unknown", "Not measured"), (None, "Not measured")])
def test_level_label(level, label):
    assert level_label(level) == label


def test_side_word():
    assert (side_word("L"), side_word("right"), side_word(None)) == ("left side", "right side", "")


JARGON = re.compile(r"\b(un)?flag(s|ged|ging)?\b|\breps?\b|±|\bL/R\b|trophy pose|step rate", re.I)
MEDICAL = re.compile(r"\b(scoliosis|kyphosis|lordosis|valgus|obliquity|Cobb|lumbar|thoracic|cervical|sagittal)\b", re.I)


def assert_plain(text: str):
    assert not JARGON.search(text), text
    assert not MEDICAL.search(re.sub(r"\([^)]*\)", "", text)), text
