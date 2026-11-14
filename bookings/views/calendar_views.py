"""
Представление календаря занятости переговорных.

Собирает данные за месяц: сетку дней, брони по датам, навигацию
prev/next. Сама сетка строится стандартным модулем calendar, а данные
броней — через bookings.selectors.booking_selectors.get_calendar_bookings.
"""
from calendar import Calendar
from datetime import datetime

from django.contrib.auth.decorators import login_required
from django.shortcuts import render
from django.utils import timezone

from bookings.selectors.booking_selectors import get_calendar_bookings


# Сетка календаря: неделя начинается с понедельника (firstweekday=0).
# Calendar — stateless, поэтому создаётся один раз на уровне модуля.
CALENDAR = Calendar(firstweekday=0)

MONTH_NAMES = {
    1: "Январь", 2: "Февраль", 3: "Март", 4: "Апрель",
    5: "Май", 6: "Июнь", 7: "Июль", 8: "Август",
    9: "Сентябрь", 10: "Октябрь", 11: "Ноябрь", 12: "Декабрь",
}


@login_required
def calendar_view(request):
    """
    Календарь броней за выбранный месяц.

    Параметр GET: month=YYYY-MM. Если он отсутствует или некорректен
    (не парсится как дата), показывается текущий месяц — без ошибки,
    чтобы ссылка «Календарь» в шапке всегда работала.

    Права:
      - обычный пользователь видит только свои брони;
      - staff видит все (фильтр в get_calendar_bookings).

    Контекст шаблона:
        weeks:          list[list[dict]] — сетка по неделям, каждая ячейка
                        {date, in_month, is_today, is_weekend, bookings}.
        bookings_data:  list[dict] — плоский список броней за месяц для JS.
        month_label:    "Май 2026" — заголовок.
        prev_month / next_month: "YYYY-MM" — ссылки навигации.
        today_month / today_date: текущие значения для подсветки.
        is_personal:    True для обычного пользователя (в шаблоне показывает
                        подпись «Мои брони»).
        current_month:  "YYYY-MM" — для проверок в шаблоне.
    """
    today = timezone.localdate()
    month_param = request.GET.get("month")
    year, month = today.year, today.month

    if month_param:
        try:
            parsed = datetime.strptime(month_param, "%Y-%m").date()
            year, month = parsed.year, parsed.month
        except ValueError:
            # Некорректный параметр — молча показываем текущий месяц.
            pass

    bookings, first_of_month, next_month = get_calendar_bookings(
        year, month, request.user
    )

    # Границы для кнопки «← Предыдущий месяц»: отдельная ветка для января,
    # потому что datetime(year, 0, 1) невалиден.
    if month == 1:
        prev_month = datetime(year - 1, 12, 1).date()
    else:
        prev_month = datetime(year, month - 1, 1).date()

    # Раскладываем брони по датам (в локальном часовом поясе) — так шаблон
    # не делает лишних преобразований. user может быть None, если аккаунт
    # удалили, а бронь осталась (FK с on_delete=SET_NULL).
    bookings_by_date: dict = {}
    bookings_data = []
    for b in bookings:
        local_start = timezone.localtime(b.start_time)
        local_end = timezone.localtime(b.end_time)
        date_key = local_start.date()

        item = {
            "id": b.id,
            "title": b.title or "Встреча",
            "start": local_start.strftime("%H:%M"),
            "end": local_end.strftime("%H:%M"),
            "room": b.room.name,
            "user": b.user.username if b.user else "Гость",
            # user_id, а не user.pk — чтобы не тянуть связанный объект
            # ещё раз (он уже select_related в селекторе).
            "is_mine": b.user_id == request.user.id,
        }
        bookings_by_date.setdefault(date_key, []).append(item)
        bookings_data.append({"date": date_key.strftime("%Y-%m-%d"), **item})

    # Строим сетку недель: каждая ячейка — день с пометками in_month,
    # is_today, is_weekend и списком броней.
    weeks = []
    for week in CALENDAR.monthdatescalendar(year, month):
        week_cells = []
        for day in week:
            week_cells.append({
                "date": day,
                "in_month": day.month == month,
                "is_today": day == today,
                "is_weekend": day.weekday() >= 5,
                "bookings": bookings_by_date.get(day, []),
            })
        weeks.append(week_cells)

    context = {
        "weeks": weeks,
        "bookings_data": bookings_data,
        "month_label": f"{MONTH_NAMES[month]} {year}",
        "prev_month": prev_month.strftime("%Y-%m"),
        "next_month": next_month.strftime("%Y-%m"),
        "today_month": today.strftime("%Y-%m"),
        "today_date": today.strftime("%Y-%m-%d"),
        "is_personal": not request.user.is_staff,
        "current_month": f"{year:04d}-{month:02d}",
    }
    return render(request, "bookings/calendar.html", context)