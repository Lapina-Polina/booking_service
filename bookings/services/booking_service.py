"""
Сервис бронирований: создание, изменение, отмена.

Единственный источник правды для бизнес-правил — Booking.clean()
(см. models.py). Сервис отвечает только за:
  - блокировку строки комнаты (сериализация конкурентных запросов);
  - транзакционность.

Валидация (пересечения, лимиты, прошлое, длительность) выполняется
в Booking.clean(), который вызывается автоматически через save() →
full_clean(). Дублировать проверки в сервисе не нужно — это гарантирует
отсутствие расхождений между web- и API-путями.
"""
from django.db import transaction

from bookings.models import Booking, Room


@transaction.atomic
def create_booking(user, room, start_time, end_time, title=None):
    """
    Создаёт активную бронь.

    select_for_update() сериализует конкурентные запросы на одну комнату:
    второй запрос ждёт коммита первого. Финальную защиту от пересечений
    обеспечивает ExclusionConstraint в PostgreSQL.
    """
    Room.objects.select_for_update().get(pk=room.pk)
    return Booking.objects.create(
        user=user,
        room=room,
        start_time=start_time,
        end_time=end_time,
        title=title or "",
        status=Booking.STATUS_ACTIVE,
    )


@transaction.atomic
def update_booking(booking, room=None, start_time=None, end_time=None, title=None):
    """
    Обновляет бронь. None = «не менять», "" для title = очистить.
    """
    target_room = room if room is not None else booking.room
    Room.objects.select_for_update().get(pk=target_room.pk)

    if room is not None:
        booking.room = room
    if start_time is not None:
        booking.start_time = start_time
    if end_time is not None:
        booking.end_time = end_time
    if title is not None:
        booking.title = title

    booking.save()
    return booking


@transaction.atomic
def cancel_booking(booking):
    """Soft-delete. Идемпотентна."""
    if booking.status == Booking.STATUS_CANCELLED:
        return booking
    booking.status = Booking.STATUS_CANCELLED
    booking.save(update_fields=["status"])
    return booking