from django.core.management.base import BaseCommand
from django.core.mail import send_mail
from django.utils import timezone
from datetime import timedelta
from bookings.models import Booking
from django.conf import settings


class Command(BaseCommand):
    help = 'Отправляет напоминания о встречах за 15 минут'

    def handle(self, *args, **kwargs):
        now = timezone.now()
        target_time = now + timedelta(minutes=15)

        # Ищем брони, которые начнутся через 15 минут
        upcoming = Booking.objects.filter(
            status=Booking.STATUS_ACTIVE,
            start_time__range=(now, target_time)
        )

        for booking in upcoming:
            if booking.user.email:
                send_mail(
                    'Напоминание о встрече',
                    f'Ваша встреча в комнате {booking.room.name} начнется через 15 минут.',
                    settings.DEFAULT_FROM_EMAIL,
                    [booking.user.email],
                    fail_silently=True,
                )
        self.stdout.write(self.style.SUCCESS(f'Отправлено напоминаний: {upcoming.count()}'))