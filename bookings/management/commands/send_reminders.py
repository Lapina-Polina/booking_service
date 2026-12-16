"""
Напоминания о встречах за N минут до начала.

Примеры:
    python manage.py send_reminders                # отправить (окно 15 минут)
    python manage.py send_reminders --dry-run      # только показать, без отправки
    python manage.py send_reminders --minutes 30   # другое окно

В production команду раз в минуту запускает сервис `reminders`
из docker-compose.yml.

Ключевое отличие от прежней версии: используется поле reminder_sent_at,
поэтому одно напоминание отправляется ровно один раз на бронь.
"""

from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from bookings.models import Booking


class Command(BaseCommand):
    help = 'Отправляет напоминания о встречах, начинающихся в ближайшие N минут'

    def add_arguments(self, parser):
        parser.add_argument(
            '--minutes',
            type=int,
            default=15,
            help='Окно в минутах до начала встречи (по умолчанию 15)',
        )
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Показать, что было бы отправлено, ничего не отправляя',
        )

    def handle(self, *args, **options):
        minutes = options['minutes']
        dry_run = options['dry_run']

        now = timezone.now()
        window_end = now + timedelta(minutes=minutes)

        # reminder_sent_at__isnull=True — главная защита от повторной отправки.
        # start_time__gt=now — уже начавшиеся встречи не напоминаем.
        candidates = (
            Booking.objects
            .select_related('room', 'user')
            .filter(
                status=Booking.STATUS_ACTIVE,
                reminder_sent_at__isnull=True,
                start_time__gt=now,
                start_time__lte=window_end,
            )
            .order_by('start_time')
        )

        sent = 0
        skipped = 0
        failed = 0

        for booking in candidates:
            with transaction.atomic():
                # Блокируем строку: если запущены два процесса одновременно,
                # второй увидит reminder_sent_at уже заполненным и пропустит.
                locked = (
                    Booking.objects
                    .select_for_update(skip_locked=True)
                    .select_related('room', 'user')
                    .filter(pk=booking.pk, reminder_sent_at__isnull=True)
                    .first()
                )
                if locked is None:
                    continue

                user = locked.user
                if not user or not user.email:
                    skipped += 1
                    self.stdout.write(f'  - {locked}: у пользователя нет e-mail, пропуск')
                    continue

                local_start = timezone.localtime(locked.start_time)
                local_end = timezone.localtime(locked.end_time)
                minutes_left = max(
                    1, round((locked.start_time - now).total_seconds() / 60)
                )

                subject = f'CORE | Через {minutes_left} мин: {locked.room.name}'
                message = (
                    f'Здравствуйте, {user.get_username()}!\n\n'
                    f'Напоминаем: через {minutes_left} мин начнётся ваша встреча.\n\n'
                    f'Комната: {locked.room.name}\n'
                    f'Начало: {local_start:%d.%m.%Y в %H:%M}\n'
                    f'Окончание: {local_end:%H:%M}\n'
                    f'Цель: {locked.title or "Встреча"}\n\n'
                    f'Если планы изменились, отмените бронь в личном кабинете.\n\n'
                    f'— CORE\n'
                )

                if dry_run:
                    self.stdout.write(f'  [dry-run] {subject} -> {user.email}')
                    sent += 1
                    continue

                try:
                    send_mail(
                        subject,
                        message,
                        settings.DEFAULT_FROM_EMAIL,
                        [user.email],
                        fail_silently=False,
                    )
                except Exception as exc:
                    # fail_silently=False: ошибку видно, а не молча съедено.
                    # Отметку не ставим — при починке почты напоминание уйдёт.
                    failed += 1
                    self.stderr.write(f'  ! {locked}: письмо не ушло ({exc})')
                    continue

                # .update() вместо .save(): save() вызывает full_clean(),
                # который может упасть на лимите броней в день и уронить цикл.
                Booking.objects.filter(pk=locked.pk).update(
                    reminder_sent_at=timezone.now()
                )
                sent += 1
                self.stdout.write(f'  + {subject} -> {user.email}')

        style = self.style.WARNING if failed else self.style.SUCCESS
        self.stdout.write(style(
            f'Напоминаний отправлено: {sent}, без e-mail: {skipped}, ошибок: {failed}'
        ))
