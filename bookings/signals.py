from django.core.mail import send_mail
from django.db import transaction
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.conf import settings

from .models import Booking


@receiver(post_save, sender=Booking, dispatch_uid="send_booking_notification")
def send_booking_notification(sender, instance, created, **kwargs):
    """
    Отправляет письмо пользователю при создании брони.
    Использует transaction.on_commit, чтобы письмо не ушло,
    если транзакция в БД внезапно откатится.
    """
    if not created:
        return

    if not instance.user or not instance.user.email:
        return

    subject = f'CORE | Бронь подтверждена: {instance.room.name}'
    message = (
        f'Здравствуйте, {instance.user.username}!\n\n'
        f'Ваша встреча успешно забронирована.\n\n'
        f'Комната: {instance.room.name}\n'
        f'Дата: {instance.start_time:%d.%m.%Y}\n'
        f'Время: {instance.start_time:%H:%M} — {instance.end_time:%H:%M}\n'
        f'Цель: {instance.title or "Встреча"}\n\n'
        f'Если планы изменятся, вы можете отменить бронь в личном кабинете.\n\n'
        f'— CORE\n'
    )

    # Отправляем письмо только после того, как данные точно записались в БД
    transaction.on_commit(lambda: send_mail(
        subject,
        message,
        settings.DEFAULT_FROM_EMAIL,
        [instance.user.email],
        fail_silently=True,
    ))