from datetime import datetime, time as dtime, timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from django.utils import timezone

from bookings.models import Booking, Room

User = get_user_model()


def slot(day_offset=1, hour=12, minute=0):
    target = timezone.localdate() + timedelta(days=day_offset)
    return timezone.make_aware(datetime.combine(target, dtime(hour, minute)))


class BookingModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.other = User.objects.create_user('u2', password='x')
        self.room = Room.objects.create(name='R1', capacity=4)
        self.room2 = Room.objects.create(name='R2', capacity=10)

    def test_end_before_start_rejected(self):
        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.user, room=self.room,
                start_time=slot(1, 12), end_time=slot(1, 11))

    def test_end_equal_start_rejected(self):
        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.user, room=self.room,
                start_time=slot(1, 12), end_time=slot(1, 12))

    def test_duration_over_4h_rejected(self):
        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.user, room=self.room,
                start_time=slot(1, 10), end_time=slot(1, 15))

    def test_duration_exactly_4h_allowed(self):
        b = Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 14))
        self.assertIsNotNone(b.pk)

    def test_past_booking_rejected(self):
        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.user, room=self.room,
                start_time=slot(-1, 12), end_time=slot(-1, 13))

    def test_edit_title_of_in_progress_meeting_allowed(self):
        b = Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 12), end_time=slot(1, 13))
        Booking.objects.filter(pk=b.pk).update(
            start_time=slot(-1, 12), end_time=slot(-1, 13))
        b.refresh_from_db()
        b.title = 'Уже идёт, правим название'
        b.save()

    def test_overlap_same_room_rejected(self):
        Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12))
        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.other, room=self.room,
                start_time=slot(1, 11), end_time=slot(1, 13))

    def test_overlap_contained_rejected(self):
        Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 14))
        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.other, room=self.room,
                start_time=slot(1, 11), end_time=slot(1, 12))

    def test_back_to_back_allowed(self):
        Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11))
        b = Booking.objects.create(user=self.other, room=self.room,
            start_time=slot(1, 11), end_time=slot(1, 12))
        self.assertIsNotNone(b.pk)

    def test_different_room_same_time_allowed(self):
        Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12))
        b = Booking.objects.create(user=self.other, room=self.room2,
            start_time=slot(1, 10), end_time=slot(1, 12))
        self.assertIsNotNone(b.pk)

    def test_cancelled_does_not_block_new(self):
        old = Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12))
        old.status = Booking.STATUS_CANCELLED
        old.save(update_fields=['status'])
        b = Booking.objects.create(user=self.other, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12))
        self.assertIsNotNone(b.pk)

    def test_edit_does_not_conflict_with_itself(self):
        b = Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11))
        b.title = 'Новое название'
        b.save()

    def test_user_conflict_across_rooms_rejected(self):
        Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12))
        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.user, room=self.room2,
                start_time=slot(1, 11), end_time=slot(1, 13))

    def test_daily_limit_3_rejected(self):
        base = timezone.localdate() + timedelta(days=1)
        for h in (9, 10, 11):
            Booking.objects.create(user=self.user, room=self.room,
                start_time=timezone.make_aware(datetime.combine(base, dtime(h))),
                end_time=timezone.make_aware(datetime.combine(base, dtime(h + 1))))
        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.user, room=self.room,
                start_time=timezone.make_aware(datetime.combine(base, dtime(12))),
                end_time=timezone.make_aware(datetime.combine(base, dtime(13))))

    def test_daily_limit_does_not_cross_days(self):
        for day in (1, 2):
            base = timezone.localdate() + timedelta(days=day)
            hours = (9, 10, 11) if day == 1 else (9,)
            for h in hours:
                Booking.objects.create(user=self.user, room=self.room,
                    start_time=timezone.make_aware(datetime.combine(base, dtime(h))),
                    end_time=timezone.make_aware(datetime.combine(base, dtime(h + 1))))
        self.assertEqual(Booking.objects.filter(user=self.user).count(), 4)

    def test_cancel_is_idempotent(self):
        b = Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11))
        b.status = Booking.STATUS_CANCELLED
        b.save(update_fields=['status'])
        b.status = Booking.STATUS_CANCELLED
        b.save(update_fields=['status'])
        self.assertEqual(b.status, Booking.STATUS_CANCELLED)