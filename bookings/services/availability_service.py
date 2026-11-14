"""
Сервис проверки доступности комнат.

Чистые функции без обращений к БД: получают список броней и интервал,
возвращают булев результат. Так проще тестировать и переиспользовать
(см. bookings/tests/test_views.py::RoomListViewTests).
"""
from django.utils import timezone


def is_fully_booked(bookings, day_start, day_end):
    """
    Проверяет, занята ли комната полностью на весь интервал [day_start, day_end).

    Логика: клиппируем брони по границам интервала, сортируем по началу,
    идём слева направо, поддерживая «до какого момента покрыто». Если
    встретили бронь, начинающуюся позже текущего покрытия — дырка, значит
    не полностью. В конце покрытие должно дотянуться до day_end.

    Границы полуоткрытые: бронь, заканчивающаяся ровно в day_start,
    не считается; бронь, начинающаяся ровно в day_end, тоже не считается.

    Функция **не фильтрует по статусу**: ожидает, что вызывающий код
    передаёт только активные брони (обычно — результат
    bookings.selectors.booking_selectors.get_bookings_for_day).

    Используется в room_views для бейджа «Занята» / «Свободна» на карточке
    комнаты.

    Args:
        bookings: итерируемое объектов Booking (или любых с start_time/end_time).
            Пустой список/QuerySet → False (комната не занята).
        day_start: datetime — начало интервала. Naive или aware;
            naive будет сконвертирован в aware через make_aware().
        day_end: datetime — конец интервала (не включая). Аналогично
            day_start. Если day_start >= day_end — False (вырожденный
            интервал).

    Returns:
        True — весь интервал покрыт активными бронями без дыр.
        False — есть дырка, нет броней, или интервал вырожденный.

    Raises:
        TypeError: если у объектов Booking поля start_time/end_time naive
            (при USE_TZ=True Django из БД всегда возвращает aware; naive
            возможен только если Booking собран вручную без make_aware).
    """
    if not bookings:
        return False
    if day_start >= day_end:
        return False

    # Приводим границы к aware, если пришли naive. Брони из БД уже aware
    # (USE_TZ=True), так что сравнение будет корректным.
    if timezone.is_naive(day_start):
        day_start = timezone.make_aware(day_start)
    if timezone.is_naive(day_end):
        day_end = timezone.make_aware(day_end)

    intervals = []
    for b in bookings:
        start = max(b.start_time, day_start)
        end = min(b.end_time, day_end)
        if start < end:
            intervals.append((start, end))

    if not intervals:
        return False

    intervals.sort(key=lambda x: x[0])

    current_end = day_start
    for start, end in intervals:
        if start > current_end:
            return False
        if end > current_end:
            current_end = end

    return current_end >= day_end