"""Сервис бронирований: создание, изменение, отмена.

Единственный источник правды для бизнес-правил — Booking.clean().
Сервис отвечает только за:
  - блокировку строк (сериализация конкурентных запросов);
  - транзакционность;
  - перевод IntegrityError от ExclusionConstraint в ValidationError.

Блокируются ДВЕ строки: пользователь и комната.
  - room  — брони одной комнаты (это же ловит ExclusionConstraint);
  - user  — правила «не более N в день» и «не в двух комнатах одновременно»,
            которые constraint поймать не может: room_id у броней разный.
Порядок блокировок фиксирован (user → room), иначе два встречных запроса
дают дедлок.
"""
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction

from bookings.models import Booking, Room

User = get_user_model()

# SQLSTATE нарушения exclusion constraint в PostgreSQL
EXCLUSION_VIOLATION = '23P01'


def _lock(user_id, *room_ids):
    """Блокирует пользователя и комнаты в фиксированном порядке."""
    User.objects.select_for_update().filter(pk=user_id).first()
    for room_id in sorted({rid for rid in room_ids if rid}):
        Room.objects.select_for_update().get(pk=room_id)


def _as_validation_error(exc):
    """ExclusionConstraint → ValidationError. Остальное пробрасываем."""
    cur = exc
    for _ in range(3):
        if cur is None:
            break
        code = getattr(cur, 'pgcode', None) or getattr(cur, 'sqlstate', None)
        if code == EXCLUSION_VIOLATION:
            return ValidationError(
                'Этот слот только что заняли. Выберите другое время.'
            )
        cur = getattr(cur, '__cause__', None)
    # запасной признак — имя constraint из миграции 0005
    if 'booking_no_overlap' in str(exc):
        return ValidationError(
            'Этот слот только что заняли. Выберите другое время.'
        )
    return None


@transaction.atomic
def create_booking(user, room, start_time, end_time, title=None):
    """Создаёт активную бронь."""
    _lock(user.pk, room.pk)
    try:
        with transaction.atomic():   # savepoint: ловим IntegrityError, не ломая внешнюю транзакцию
            return Booking.objects.create(
                user=user,
                room=room,
                start_time=start_time,
                end_time=end_time,
                title=title or "",
                status=Booking.STATUS_ACTIVE,
            )
    except IntegrityError as exc:
        translated = _as_validation_error(exc)
        if translated is None:
            raise
        raise translated from exc


@transaction.atomic
def update_booking(booking, user=None, room=None, start_time=None,
                   end_time=None, title=None):
    """Обновляет бронь. None = «не менять», "" для title = очистить."""
    target_room = room if room is not None else booking.room
    # блокируем и старую, и новую комнату: при переносе затрагиваются обе
    # Блокируем владельца брони, а не актора: правила лимита и
    # «не в двух комнатах» проверяются именно для владельца.
    _lock(booking.user_id, booking.room_id, target_room.pk)

    # Перечитываем строку под блокировкой: объект мог устареть
    # (бронь отменили в другой вкладке) — иначе save() вернёт её в active.
    booking = Booking.objects.select_for_update().get(pk=booking.pk)
    if booking.status == Booking.STATUS_CANCELLED:
        raise ValidationError('Нельзя изменить отменённое бронирование.')

    if room is not None:
        booking.room = room
    if start_time is not None:
        booking.start_time = start_time
    if end_time is not None:
        booking.end_time = end_time
    if title is not None:
        booking.title = title

    try:
        with transaction.atomic():
            booking.save()
    except IntegrityError as exc:
        translated = _as_validation_error(exc)
        if translated is None:
            raise
        raise translated from exc
    return booking


@transaction.atomic
def cancel_booking(booking):
    """Soft-delete. Идемпотентна."""
    if booking.status == Booking.STATUS_CANCELLED:
        return booking
    booking.status = Booking.STATUS_CANCELLED
    booking.save(update_fields=['status'])
    return booking