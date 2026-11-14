"""
Селекторы отчётов.

Агрегация в Python: портируемо между SQLite и PostgreSQL (не полагаемся
на Sum(interval), которого нет в SQLite) и позволяет корректно клиповать
длительность по границам периода — бронь, пересекающая границу месяца,
не завышает total_hours в обоих месяцах.

Для отчёта (admin-only, не hot path) одного прохода по строкам достаточно.
"""
from collections import defaultdict
from datetime import datetime, time as dtime

from django.utils import timezone

from bookings.models import Booking


def get_room_usage_stats(start_date=None, end_date=None):
    today = timezone.localdate()
    if start_date is None:
        start_date = today.replace(day=1)
    if end_date is None:
        if today.month == 12:
            end_date = today.replace(year=today.year + 1, month=1, day=1)
        else:
            end_date = today.replace(month=today.month + 1, day=1)

    start_dt = timezone.make_aware(datetime.combine(start_date, dtime.min))
    end_dt = timezone.make_aware(datetime.combine(end_date, dtime.min))

    rows = (
        Booking.objects
        .filter(
            status=Booking.STATUS_ACTIVE,
            start_time__lt=end_dt,
            end_time__gt=start_dt,
        )
        .values("room__name", "start_time", "end_time")
    )

    agg = defaultdict(lambda: {"booking_count": 0, "total_seconds": 0.0})
    for r in rows:
        clipped_start = max(r["start_time"], start_dt)
        clipped_end = min(r["end_time"], end_dt)
        if clipped_end <= clipped_start:
            continue
        agg[r["room__name"]]["booking_count"] += 1
        agg[r["room__name"]]["total_seconds"] += (
            clipped_end - clipped_start
        ).total_seconds()

    return [
        {
            "room_name": name,
            "booking_count": data["booking_count"],
            "total_hours": round(data["total_seconds"] / 3600.0, 1),
        }
        for name, data in sorted(agg.items(), key=lambda kv: kv[0])
    ]