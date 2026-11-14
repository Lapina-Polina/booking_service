"""
Селекторы бронирований.

Слой только для чтения: сложные запросы к БД, никаких изменений данных
и никакой бизнес-логики. Все write-операции — в
bookings/services/booking_service.py.
"""
from datetime import datetime, time as dtime, timedelta

from django.utils import timezone

from bookings.models import Booking


def get_bookings_for_day(target_date):
    """
    Активные брони за указанный календарный день.

    Возвращает ВСЕ брони дня, включая чужие — это необходимо для расчёта
    занятости комнат (is_busy). Для отображения названий view должен
    маскировать чужие встречи (см. bookings/views/room_views.py).
    """
    start_of_day = timezone.make_aware(datetime.combine(target_date, dtime.min))
    end_of_day = timezone.make_aware(
        datetime.combine(target_date + timedelta(days=1), dtime.min)
    )

    return (
        Booking.objects
        .filter(
            status=Booking.STATUS_ACTIVE,
            start_time__lt=end_of_day,
            end_time__gt=start_of_day,
        )
        .select_related("room", "user")
        .order_by("start_time")
    )


def get_busy_room_ids(slot_start, slot_end):
    """
    ID комнат, занятых активной бронью в интервале [slot_start, slot_end).
    """
    return (
        Booking.objects
        .filter(
            status=Booking.STATUS_ACTIVE,
            start_time__lt=slot_end,
            end_time__gt=slot_start,
        )
        .values_list("room_id", flat=True)
    )


def get_calendar_bookings(year, month, user):
    """
    Брони за месяц для календаря.

    Возвращает (queryset, first_of_month, next_month). Обычный
    пользователь видит только свои брони, staff — все.
    """
    first_of_month = datetime(year, month, 1).date()
    next_month = (
        datetime(year + 1, 1, 1).date()
        if month == 12
        else datetime(year, month + 1, 1).date()
    )
    start_dt = timezone.make_aware(datetime.combine(first_of_month, dtime.min))
    end_dt = timezone.make_aware(datetime.combine(next_month, dtime.min))

    bookings = (
        Booking.objects
        .filter(
            status=Booking.STATUS_ACTIVE,
            start_time__lt=end_dt,
            end_time__gt=start_dt,
        )
        .select_related("room", "user")
        .order_by("start_time")
    )

    if not user.is_staff:
        bookings = bookings.filter(user=user)

    return bookings, first_of_month, next_month


def get_busy_slots_for_api(room, target_date):
    """Занятые слоты комнаты за день — для AJAX-подсветки на форме."""
    start_of_day = timezone.make_aware(datetime.combine(target_date, dtime.min))
    end_of_day = timezone.make_aware(
        datetime.combine(target_date + timedelta(days=1), dtime.min)
    )

    bookings = (
        Booking.objects
        .filter(
            room=room,
            status=Booking.STATUS_ACTIVE,
            start_time__lt=end_of_day,
            end_time__gt=start_of_day,
        )
        .order_by("start_time")
    )

    return [
        {
            "start": timezone.localtime(b.start_time).strftime("%H:%M"),
            "end": timezone.localtime(b.end_time).strftime("%H:%M"),
        }
        for b in bookings
    ]