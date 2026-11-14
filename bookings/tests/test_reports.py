from datetime import datetime, time as dtime, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from bookings.models import Booking, Room

User = get_user_model()


def slot(day_offset=1, hour=12, minute=0):
    target = timezone.localdate() + timedelta(days=day_offset)
    return timezone.make_aware(datetime.combine(target, dtime(hour, minute)))


class ReportViewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.staff = User.objects.create_user('staff', password='x', is_staff=True)
        self.room = Room.objects.create(name='R1', capacity=4)
        self.room2 = Room.objects.create(name='R2', capacity=10)

    def _seed(self):
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12),
        )
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(2, 10), end_time=slot(2, 11),
        )
        Booking.objects.create(
            user=self.user, room=self.room2,
            start_time=slot(1, 14), end_time=slot(1, 15),
        )

    def test_non_staff_redirected(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('report'))
        self.assertEqual(response.status_code, 302)

    def test_staff_gets_report(self):
        self.client.login(username='staff', password='x')
        self._seed()
        response = self.client.get(reverse('report'))
        self.assertEqual(response.status_code, 200)
        data = {row['room_name']: row for row in response.context['report_data']}
        self.assertEqual(data['R1']['booking_count'], 2)
        self.assertEqual(data['R1']['total_hours'], 3.0)
        self.assertEqual(data['R2']['booking_count'], 1)
        self.assertEqual(data['R2']['total_hours'], 1.0)

    def test_cancelled_excluded_from_report(self):
        self.client.login(username='staff', password='x')
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        cancelled = Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(2, 10), end_time=slot(2, 11),
        )
        cancelled.status = Booking.STATUS_CANCELLED
        cancelled.save(update_fields=['status'])

        response = self.client.get(reverse('report'))
        data = {row['room_name']: row for row in response.context['report_data']}
        self.assertEqual(data['R1']['booking_count'], 1)


class ExportCsvViewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.staff = User.objects.create_user('staff', password='x', is_staff=True)
        self.room = Room.objects.create(name='R1', capacity=4)

    def test_non_staff_redirected(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('export_report_csv'))
        self.assertEqual(response.status_code, 302)

    def test_staff_gets_csv(self):
        self.client.login(username='staff', password='x')
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12),
        )
        response = self.client.get(reverse('export_report_csv'))
        self.assertEqual(response.status_code, 200)
        self.assertIn('text/csv', response['Content-Type'])
        self.assertIn('attachment', response['Content-Disposition'])

        content = response.content.decode('utf-8-sig')
        lines = content.strip().splitlines()
        self.assertEqual(
            lines[0].split(';'),
            ['Переговорная', 'Количество броней', 'Всего часов'],
        )
        self.assertTrue(any('R1;1;2.0' in line for line in lines))