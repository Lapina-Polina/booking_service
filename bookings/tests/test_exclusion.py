from datetime import datetime, time as dtime, timedelta

from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection, transaction
from django.test import TestCase
from django.utils import timezone

from bookings.models import Booking, Room

User = get_user_model()


def slot(day_offset=1, hour=12):
    target = timezone.localdate() + timedelta(days=day_offset)
    return timezone.make_aware(datetime.combine(target, dtime(hour)))


class ExclusionConstraintTests(TestCase):
    """
    На SQLite constraint не создаётся (btree_gist недоступен),
    поэтому тесты пропускаются. На PostgreSQL — проверяют, что
    DB физически не даст вставить пересечение.
    """

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        if connection.vendor != 'postgresql':
            raise cls.skipTest(cls, 'EXCLUDE constraint доступен только на PostgreSQL')

    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.other = User.objects.create_user('u2', password='x')
        self.room = Room.objects.create(name='R1', capacity=4)

    def test_overlap_rejected_by_database(self):
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12),
        )

        # Обходим Python-валидацию (Booking.clean) через bulk_create,
        # чтобы проверить именно DB constraint.
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Booking.objects.bulk_create([
                    Booking(
                        user=self.other, room=self.room,
                        start_time=slot(1, 11), end_time=slot(1, 13),
                    ),
                ])

    def test_cancelled_booking_does_not_block(self):
        cancelled = Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12),
        )
        cancelled.status = Booking.STATUS_CANCELLED
        cancelled.save(update_fields=['status'])

        # Тот же слот должен пройти — старая бронь отменена
        new = Booking.objects.create(
            user=self.other, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12),
        )
        self.assertEqual(new.status, Booking.STATUS_ACTIVE)