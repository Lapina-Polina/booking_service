from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils import timezone

from .models import Booking


@receiver(post_save, sender=Booking, dispatch_uid="send_booking_notification")
def send_booking_notification(sender, instance, created, **kwargs):
    """
    Отправляет письмо пользователю при создании брони.

    transaction.on_commit — письмо уходит только после успешного
    коммита: если транзакция откатится (например, на ExclusionConstraint),
    пользователь не получит подтверждение о несуществующей брони.

    Время переводится в локальный пояс (TIME_ZONE) — иначе в письме
    оказалось бы UTC.
    """
    if not created:
        return

    if not instance.user or not instance.user.email:
        return

    local_start = timezone.localtime(instance.start_time)
    local_end = timezone.localtime(instance.end_time)
    booking_pk = instance.pk
    email = instance.user.email
    username = instance.user.username
    room_name = instance.room.name
    title = instance.title or "Встреча"

    subject = f'CORE | Бронь подтверждена: {room_name}'
    message = (
        f"Здравствуйте, {username}!\n\n"
        "Ваша встреча успешно забронирована.\n\n"
        f"Комната: {room_name}\n"
        f"Дата: {local_start:%d.%m.%Y}\n"
        f"Время: {local_start:%H:%M} — {local_end:%H:%M}\n"
        f"Цель: {title}\n\n"
        "Если планы изменятся, вы можете отменить бронь в личном кабинете.\n\n"
        "— CORE"
    )

    def _send():
        import logging
        try:
            send_mail(
                subject, message, settings.DEFAULT_FROM_EMAIL, [email],
                fail_silently=False,
            )
        except Exception:
            # Ошибка почты не должна ронять создание брони,
            # но и глотать её молча нельзя — пишем в лог.
            logging.getLogger(__name__).exception(
                'Не удалось отправить письмо о брони #%s', booking_pk
            )

    transaction.on_commit(_send)
