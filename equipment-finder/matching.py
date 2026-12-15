# SPDX-License-Identifier: Apache-2.0
"""A small, local classifier for the three tasks covered by the demo catalogue."""

import math
import re
from collections import Counter


TASKS = {
    "typing": "Typing and reaching keys",
    "pointing": "Moving and clicking the pointer",
    "seeing": "Seeing the letters on the keyboard",
}

EXAMPLES = {
    "typing": (
        "type with one hand",
        "typing in class with limited movement",
        "reach keys with short fingers",
        "hard to reach across the keyboard",
        "hits nearby keys by accident",
        "press one letter at a time",
        "write homework on the computer",
        "enter text without stretching",
        "push keyboard buttons",
        "can't stretch their hand far when they type",
    ),
    "pointing": (
        "move the mouse without sliding it",
        "moving and clicking the pointer",
        "control the cursor",
        "hard to use the mouse",
        "point and click on a screen",
        "drag an object on a computer",
        "pointing at icons",
        "cannot grip a mouse",
        "move the arrow on screen",
        "click the icons one handed",
    ),
    "seeing": (
        "can't see the letters on the keyboard",
        "read the letters printed on keys",
        "larger letters and numbers",
        "see small labels on the keys",
        "need big print on the keyboard",
        "need high contrast key labels",
        "hard to make out the lettering",
        "low vision and small print",
        "big bright characters for the keys",
        "identify letters by sight",
    ),
}

STOP_WORDS = frozenset("""
    a an at by can cannot child children could for from has have help i in is it
    s my need needs of on one or our she he they the their to use using want
    wants we what with would without you your
""".split())
INFLECTIONS = {"types": "type", "typing": "type", "typed": "type", "clicks": "click", "clicking": "click"}


def tokens(text):
    return [
        INFLECTIONS.get(word, word)
        for word in re.findall(r"[a-z]+", text.lower())
        if word not in STOP_WORDS
    ]


COUNTS = {
    task: Counter(token for phrase in examples for token in tokens(phrase))
    for task, examples in EXAMPLES.items()
}
VOCABULARY = frozenset().union(*COUNTS.values())
TOTALS = {task: sum(counts.values()) for task, counts in COUNTS.items()}
DISCRIMINATORS = {
    task: set(counts).difference(*(set(other) for label, other in COUNTS.items() if label != task))
    for task, counts in COUNTS.items()
}


def classify(text):
    """Return a catalogue task or abstain when evidence is sparse or mixed."""
    known_words = set(tokens(text)) & VOCABULARY
    if len(known_words) < 2:
        return None

    scores = {
        task: sum(math.log((counts[word] + 1) / (TOTALS[task] + len(VOCABULARY)))
                  for word in known_words)
        for task, counts in COUNTS.items()
    }
    best, runner_up, *_ = sorted(scores, key=scores.get, reverse=True)
    if not known_words & DISCRIMINATORS[best] or scores[best] - scores[runner_up] < 0.7:
        return None
    return best
