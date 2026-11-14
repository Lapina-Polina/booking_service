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


class BusySlotsApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.room = Room.objects.create(name='R1', capacity=4)

    def test_requires_login(self):
        response = self.client.get(reverse('get_busy_slots'), {
            'room_id': self.room.pk,
            'date': timezone.localdate().isoformat(),
        })
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse('login'), response.url)

    def test_missing_params_returns_400(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('get_busy_slots'))
        self.assertEqual(response.status_code, 400)

    def test_bad_room_id_returns_400(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('get_busy_slots'), {
            'room_id': 'not-a-number',
            'date': timezone.localdate().isoformat(),
        })
        self.assertEqual(response.status_code, 400)

    def test_unknown_room_returns_404(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('get_busy_slots'), {
            'room_id': 999999,
            'date': timezone.localdate().isoformat(),
        })
        self.assertEqual(response.status_code, 404)

    def test_bad_date_returns_400(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('get_busy_slots'), {
            'room_id': self.room.pk,
            'date': 'not-a-date',
        })
        self.assertEqual(response.status_code, 400)

    def test_valid_request_returns_busy_slots(self):
        self.client.login(username='u1', password='x')
        tomorrow = timezone.localdate() + timedelta(days=1)
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12),
        )
        response = self.client.get(reverse('get_busy_slots'), {
            'room_id': self.room.pk,
            'date': tomorrow.isoformat(),
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn('busy_slots', data)
        self.assertEqual(len(data['busy_slots']), 1)
        self.assertEqual(data['busy_slots'][0]['start'], '10:00')
        self.assertEqual(data['busy_slots'][0]['end'], '12:00')

    def test_post_method_not_allowed(self):
        self.client.login(username='u1', password='x')
        response = self.client.post(reverse('get_busy_slots'), {
            'room_id': self.room.pk,
            'date': timezone.localdate().isoformat(),
        })
        self.assertEqual(response.status_code, 405)