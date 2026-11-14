from datetime import datetime, time as dtime, timedelta

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase
from django.utils import timezone

from bookings.models import Booking, Room

User = get_user_model()


def slot(day_offset=1, hour=12):
    target = timezone.localdate() + timedelta(days=day_offset)
    return timezone.make_aware(datetime.combine(target, dtime(hour)))


class BookingNotificationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            'u1', password='x', email='u1@example.com',
        )
        self.no_email_user = User.objects.create_user(
            'u2', password='x', email='',
        )
        self.room = Room.objects.create(name='R1', capacity=4)

    def test_email_sent_on_create(self):
        mail.outbox = []
        # ФИКС: Эмулируем коммит транзакции, чтобы сработал transaction.on_commit()
        with self.captureOnCommitCallbacks(execute=True):
            Booking.objects.create(
                user=self.user, room=self.room,
                start_time=slot(1, 10), end_time=slot(1, 11),
                title='Standup',
            )
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('R1', mail.outbox[0].subject)
        self.assertEqual(mail.outbox[0].to, ['u1@example.com'])
        self.assertIn('Standup', mail.outbox[0].body)

    def test_no_email_on_update(self):
        b = Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
            title='Standup',
        )
        mail.outbox = []
        b.title = 'Renamed'
        b.save()
        self.assertEqual(len(mail.outbox), 0)

    def test_no_email_if_user_has_no_email(self):
        mail.outbox = []
        with self.captureOnCommitCallbacks(execute=True):
            Booking.objects.create(
                user=self.no_email_user, room=self.room,
                start_time=slot(1, 10), end_time=slot(1, 11),
            )
        self.assertEqual(len(mail.outbox), 0)