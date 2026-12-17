"""Чтение данных для блока «Сегодня» на главной странице.

Зачем отдельный модуль: в room_views.py логика «что показать в блоке»
не должна занимать 60 строк. Здесь только чтение и раскладка слотов,
никаких записей и никакой валидации.

Блок показывает занятость комнат по часам — единственный элемент
главной, который объясняет продукт за секунду. Поэтому данные должны
быть настоящими: пустая полоса честнее выдуманных чисел, но и она
не объясняет ничего.

Гранулярность — один час. Рабочий день 8:00–23:00, значит 15 слотов:
8:00–9:00, 9:00–10:00, ... 22:00–23:00.
"""
from datetime import datetime, time, timedelta

from django.utils import timezone

from bookings.models import Booking, Room

# Рабочее окно блока. Согласовано с WORK_DAY_START / WORK_DAY_END во views
# и с диапазоном start_hours / end_hours в форме бронирования.
RAIL_START_HOUR = 8
RAIL_END_HOUR = 23

# Шаги подписей под шкалой, в порядке предпочтения. Нужен такой, при
# котором весь диапазон делится нацело и подписей не больше семи —
# иначе на телефоне они наезжают друг на друга.
TICK_STEPS = (2, 3, 5)

MONTHS_GENITIVE = (
    "января", "февраля", "марта", "апреля", "мая", "июня",
    "июля", "августа", "сентября", "октября", "ноября", "декабря",
)

WEEKDAYS = (
    "понедельник", "вторник", "среда", "четверг",
    "пятница", "суббота", "воскресенье",
)


def _tick_step(span):
    """Подобрать шаг подписей: диапазон делится нацело, подписей <= 7."""
    for step in TICK_STEPS:
        if span % step == 0 and span // step <= 6:
            return step
    return span


def _date_label(target_date):
    """«23 ноября, понедельник» — без локали, чтобы не зависеть от LANGUAGE_CODE."""
    month = MONTHS_GENITIVE[target_date.month - 1]
    weekday = WEEKDAYS[target_date.weekday()]
    return f"{target_date.day} {month}, {weekday}"


def get_dayrail_context(target_date, user=None, rooms=None, bookings=None):
    """Собрать контекст блока «Сегодня».

    Аргументы:
        target_date — дата, занятость которой показываем (обычно filter_date);
        user        — для пометки «моя бронь»; аноним даёт mine=False везде;
        rooms       — готовый список комнат (иначе берём все из БД);
        bookings    — готовый список броней дня (иначе выбираем сами).

    bookings обычно передаются из view (брони дня уже загружены для
    карточек). rooms не передаются — блок показывает занятость ВСЕХ
    комнат, независимо от фильтров каталога.

    Возвращает dict с ключами dayrail_* и date_label / free_count /
    total_count / next_window / now_pct — шаблон понимает их напрямую.
    """
    tz = timezone.get_current_timezone()
    now = timezone.localtime()
    is_today = target_date == now.date()

    rooms = list(rooms) if rooms is not None else list(Room.objects.all())

    if bookings is None:
        bookings = list(
            Booking.objects.filter(
                status=Booking.STATUS_ACTIVE,
                start_time__date=target_date,
            )
        )
    else:
        bookings = list(bookings)

    hours = list(range(RAIL_START_HOUR, RAIL_END_HOUR))  # 8..22 — 15 слотов
    span = len(hours)

    # Границы слотов считаем один раз, а не внутри цикла по комнатам.
    slot_bounds = []
    for hour in hours:
        start = timezone.make_aware(
            datetime.combine(target_date, time(hour, 0)), tz
        )
        slot_bounds.append((start, start + timedelta(hours=1)))

    by_room = {}
    for booking in bookings:
        if booking.status == Booking.STATUS_ACTIVE:
            by_room.setdefault(booking.room_id, []).append(booking)

    user_id = user.id if (user is not None and user.is_authenticated) else None

    rail_rooms = []
    for room in rooms:
        room_bookings = by_room.get(room.id, [])
        slots = []
        busy_count = 0
        for slot_start, slot_end in slot_bounds:
            # Пересечение интервалов: бронь [s, e) накрывает слот [S, E),
            # если s < E и e > S. Касание границ занятостью не считается.
            overlapping = [
                b for b in room_bookings
                if b.start_time < slot_end and b.end_time > slot_start
            ]
            busy = bool(overlapping)
            if busy:
                busy_count += 1
            mine = user_id is not None and any(
                b.user_id == user_id for b in overlapping
            )
            slots.append({"busy": busy, "mine": mine})

        rail_rooms.append({
            "name": room.name,
            "slots": slots,
            "busy_count": busy_count,
        })

    total_count = len(rail_rooms)

    # Позиция «сейчас» на шкале. Только для сегодняшней даты и только
    # внутри рабочего окна — иначе линия висела бы на краю.
    now_index = None
    now_pct = None
    if is_today and RAIL_START_HOUR <= now.hour < RAIL_END_HOUR:
        now_index = now.hour - RAIL_START_HOUR
        minutes_from_start = (now.hour - RAIL_START_HOUR) * 60 + now.minute
        now_pct = round(minutes_from_start / (span * 60) * 100, 1)

    # «Свободно» означает разное в зависимости от даты:
    # сегодня — свободно прямо сейчас; другой день — свободно весь день.
    if not total_count:
        free_count = 0
    elif now_index is not None:
        free_count = sum(
            1 for room in rail_rooms if not room["slots"][now_index]["busy"]
        )
    else:
        free_count = sum(1 for room in rail_rooms if room["busy_count"] == 0)

    # Ближайшее окно показываем только если сейчас всё занято —
    # иначе это шум: человек и так видит свободную клетку.
    next_window = None
    if total_count and free_count == 0:
        start_index = now_index if now_index is not None else 0
        for index in range(start_index, span):
            if any(not room["slots"][index]["busy"] for room in rail_rooms):
                next_window = f"с {hours[index]:02d}:00"
                break

    step = _tick_step(span)
    ticks = [
        str(hour)
        for hour in range(RAIL_START_HOUR, RAIL_END_HOUR + 1, step)
    ]

    return {
        "dayrail_rooms": rail_rooms,
        "dayrail_hours": hours,
        "dayrail_ticks": ticks,
        "dayrail_date": target_date,
        "dayrail_is_today": is_today,
        "date_label": _date_label(target_date),
        "free_count": free_count,
        "total_count": total_count,
        "next_window": next_window,
        "now_pct": now_pct,
    }
