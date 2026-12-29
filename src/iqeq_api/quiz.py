from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class IqQuestion:
    id: int
    text: str
    options: tuple[str, ...]
    correct: int


@dataclass(frozen=True)
class EqQuestion:
    id: int
    text: str
    reverse: bool


IQ_QUESTIONS: tuple[IqQuestion, ...] = (
    IqQuestion(1, "Продолжи ряд: 2, 4, 8, 16, …", ("24", "32", "64", "20"), 1),
    IqQuestion(2, "Продолжи ряд: 1, 1, 2, 3, 5, 8, …", ("11", "12", "13", "15"), 2),
    IqQuestion(3, "Что лишнее?", ("Квадрат", "Круг", "Треугольник", "Куб"), 3),
    IqQuestion(4, "Птица — гнездо, пчела — ?", ("Мёд", "Улей", "Цветок", "Жало"), 1),
    IqQuestion(
        5,
        "Все коты — животные, а некоторые животные — пушистые. Что точно верно?",
        ("Все коты пушистые", "Некоторые пушистые — животные", "Ни один кот не пушистый", "Все пушистые — коты"),
        1,
    ),
    IqQuestion(6, "Продолжи ряд: 3, 7, 15, 31, …", ("47", "55", "63", "62"), 2),
    IqQuestion(7, "Продолжи: А, В, Д, Ё, …", ("Е", "Ж", "З", "И"), 1),
    IqQuestion(8, "В комнате горело 5 свечей, 2 погасли. Сколько свечей осталось?", ("3", "5", "2", "0"), 1),
    IqQuestion(9, "Продолжи ряд: 2, 6, 12, 20, 30, …", ("36", "40", "42", "44"), 2),
    IqQuestion(10, "Часы показывают ровно 3:00. Какой угол между стрелками?", ("45°", "60°", "90°", "120°"), 2),
    IqQuestion(
        11,
        "Улитка ползёт по столбу высотой 10 м: днём поднимается на 3 м, "
        "ночью сползает на 2 м. За сколько дней доберётся до верха?",
        ("8", "9", "10", "7"),
        0,
    ),
    IqQuestion(12, "Продолжи ряд: 3, 4, 6, 9, 13, …", ("17", "18", "19", "16"), 1),
)

EQ_QUESTIONS: tuple[EqQuestion, ...] = (
    EqQuestion(1, "Я замечаю, что чувствуют другие, даже если они не говорят об этом.", reverse=False),
    EqQuestion(2, "В споре мне важнее доказать правоту, чем понять собеседника.", reverse=True),
    EqQuestion(
        3, "Если друг расстроен, я обычно понимаю, что ему нужно: поддержать или оставить в покое.", reverse=False
    ),
    EqQuestion(4, "Я легко выхожу из себя, когда что-то идёт не по-моему.", reverse=True),
    EqQuestion(5, "В напряжённой ситуации я сохраняю спокойствие и могу трезво думать.", reverse=False),
    EqQuestion(6, "Мне трудно распознать, когда человеку плохо, если он прямо не сказал.", reverse=True),
    EqQuestion(7, "Я могу спокойно сказать «нет», не чувствуя вины.", reverse=False),
    EqQuestion(8, "Критику я воспринимаю как личное оскорбление.", reverse=True),
)

EQ_SCALE: tuple[str, ...] = (
    "Совсем не про меня",
    "Скорее не про меня",
    "Иногда так",
    "Скорее про меня",
    "Точно про меня",
)

IQ_LEVEL_THRESHOLDS: tuple[tuple[float, int], ...] = ((0.75, 3), (0.4, 2))
EQ_LEVEL_THRESHOLDS: tuple[tuple[float, int], ...] = ((0.7, 3), (0.4, 2))


def iq_level_for(score: int, total: int) -> int:
    ratio = score / total if total else 0.0
    for threshold, level in IQ_LEVEL_THRESHOLDS:
        if ratio >= threshold:
            return level
    return 1


def score_iq(answers: dict[int, int]) -> tuple[int, int]:
    """Возвращает (число правильных ответов, всего вопросов)."""
    correct = sum(1 for q in IQ_QUESTIONS if answers.get(q.id) == q.correct)
    return correct, len(IQ_QUESTIONS)


def score_eq(answers: dict[int, int]) -> tuple[int, int]:
    """Возвращает (сумму баллов, максимум). Прямые вопросы: 1–5, обратные: 6–x."""
    total = 0
    for q in EQ_QUESTIONS:
        value = answers[q.id]
        total += 6 - value if q.reverse else value
    return total, 4 * len(EQ_QUESTIONS) + len(EQ_QUESTIONS)


def eq_level_for(score: int, total_questions: int = len(EQ_QUESTIONS)) -> int:
    ratio = (score - total_questions) / (4 * total_questions)
    for threshold, level in EQ_LEVEL_THRESHOLDS:
        if ratio >= threshold:
            return level
    return 1
