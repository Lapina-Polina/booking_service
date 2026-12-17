"""Демонстрация защиты от гонок: два потока бьют в один слот.

Ожидаемый результат: один поток создаёт бронь, второй получает
ValidationError («слот только что заняли») — не 500 и не две брони.

Запуск: docker compose exec web python manage.py demo_race
"""
import threading
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.test.utils import override_settings
from django.db import connections
from django.utils import timezone

from bookings.models import Booking, Room
from bookings.services.booking_service import create_booking


def _pick_free_slot(room):
    """Ближайший свободный часовой слот завтра, 9:00-18:00 по Москве."""
    from datetime import datetime, time as dtime

    tz = timezone.get_current_timezone()
    day = timezone.localdate() + timedelta(days=1)
    for hour in range(9, 18):
        start = timezone.make_aware(datetime.combine(day, dtime(hour, 0)), tz)
        end = start + timedelta(hours=1)
        busy = Booking.objects.filter(
            room=room, status=Booking.STATUS_ACTIVE,
            start_time__lt=end, end_time__gt=start,
        ).exists()
        if not busy:
            return start, end
    raise CommandError('Не нашлось свободного слота для демонстрации завтра.')


class Command(BaseCommand):
    help = 'Проверяет, что параллельные бронирования одного слота не проходят'

    @override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
    def handle(self, *args, **options):
        if connections['default'].vendor != 'postgresql':
            raise CommandError(
                'demo_race требует PostgreSQL: на SQLite ExclusionConstraint '
                'не создаётся, и гонка не защищена на уровне БД.'
            )
        User = get_user_model()
        room = Room.objects.first()
        user = User.objects.filter(is_staff=False).first() or User.objects.first()
        if not room or not user:
            self.stderr.write('Нужны хотя бы одна комната и один пользователь.')
            return

        start, end = _pick_free_slot(room)

        results = []
        barrier = threading.Barrier(2)

        def book(tag):
            barrier.wait()          # оба потока стартуют одновременно
            try:
                booking = create_booking(user, room, start, end, f'race-{tag}')
                results.append((tag, 'OK', f'создана бронь #{booking.pk}'))
            except ValidationError as exc:
                results.append((tag, 'REJECTED', str(exc.messages[0])))
            except Exception as exc:                        # noqa: BLE001
                results.append((tag, type(exc).__name__, str(exc)))
            finally:
                connections.close_all()

        threads = [threading.Thread(target=book, args=(t,)) for t in ('A', 'B')]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.stdout.write(
            f'\nСлот: {room.name} {timezone.localtime(start):%d.%m %H:%M}'
            f'–{timezone.localtime(end):%H:%M}\n'
        )
        for tag, status, info in sorted(results):
            self.stdout.write(f'  Поток {tag}: {status} — {info}')

        created = sum(1 for _, s, _ in results if s == 'OK')
        if created == 1:
            self.stdout.write(self.style.SUCCESS(
                '\nГонка обработана корректно: создана ровно 1 бронь.\n'
            ))
        else:
            self.stderr.write(self.style.ERROR(
                f'\nСоздано броней: {created}. Защита не работает!\n'
            ))

        Booking.objects.filter(title__startswith='race-').delete()
