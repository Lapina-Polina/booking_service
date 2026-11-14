from datetime import datetime, time as dtime, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from bookings.models import Booking, Room

User = get_user_model()


def slot(day_offset=1, hour=12, minute=0):
    target = timezone.localdate() + timedelta(days=day_offset)
    return timezone.make_aware(datetime.combine(target, dtime(hour, minute)))


def iso(dt):
    return dt.isoformat()


class ApiAuthTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')

    def test_anonymous_cannot_list_bookings(self):
        response = self.client.get('/api/bookings/')
        self.assertIn(response.status_code, (401, 403))

    def test_anonymous_cannot_create_booking(self):
        room = Room.objects.create(name='R1', capacity=4)
        response = self.client.post('/api/bookings/', {
            'room': room.pk, 'title': 'x',
            'start_time': iso(slot(1, 10)),
            'end_time': iso(slot(1, 11)),
        })
        self.assertIn(response.status_code, (401, 403))
        self.assertEqual(Booking.objects.count(), 0)

    def test_jwt_token_obtain(self):
        response = self.client.post('/api/token/', {
            'username': 'u1', 'password': 'x',
        })
        self.assertEqual(response.status_code, 200)
        self.assertIn('access', response.json())
        self.assertIn('refresh', response.json())

    def test_rooms_are_public(self):
        Room.objects.create(name='R1', capacity=4)
        response = self.client.get('/api/rooms/')
        self.assertEqual(response.status_code, 200)


class ApiBookingCrudTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.other = User.objects.create_user('u2', password='x')
        self.staff = User.objects.create_user('staff', password='x', is_staff=True)
        self.room = Room.objects.create(name='R1', capacity=4)
        self.room2 = Room.objects.create(name='R2', capacity=10)
        self.client = APIClient()

    def test_authenticated_can_create_booking(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post('/api/bookings/', {
            'room': self.room.pk, 'title': 'Standup',
            'start_time': iso(slot(1, 10)),
            'end_time': iso(slot(1, 11)),
        })
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(Booking.objects.count(), 1)
        b = Booking.objects.first()
        self.assertEqual(b.user, self.user)
        self.assertEqual(b.status, Booking.STATUS_ACTIVE)

    def test_api_overlap_returns_400(self):
        self.client.force_authenticate(user=self.user)
        Booking.objects.create(
            user=self.other, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        response = self.client.post('/api/bookings/', {
            'room': self.room.pk, 'title': 'x',
            'start_time': iso(slot(1, 10, 30)),
            'end_time': iso(slot(1, 11, 30)),
        })
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Booking.objects.count(), 1)

    def test_api_past_returns_400(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post('/api/bookings/', {
            'room': self.room.pk, 'title': 'x',
            'start_time': iso(slot(-1, 10)),
            'end_time': iso(slot(-1, 11)),
        })
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Booking.objects.count(), 0)

    def test_user_sees_only_own_bookings(self):
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        Booking.objects.create(
            user=self.other, room=self.room2,
            start_time=slot(2, 10), end_time=slot(2, 11),
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.get('/api/bookings/')
        self.assertEqual(response.status_code, 200)
        data = response.json()
        results = data['results'] if 'results' in data else data
        self.assertEqual(len(results), 1)

    def test_staff_sees_all_bookings(self):
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        Booking.objects.create(
            user=self.other, room=self.room2,
            start_time=slot(2, 10), end_time=slot(2, 11),
        )
        self.client.force_authenticate(user=self.staff)
        response = self.client.get('/api/bookings/')
        data = response.json()
        results = data['results'] if 'results' in data else data
        self.assertEqual(len(results), 2)

    def test_cannot_edit_other_users_booking(self):
        b = Booking.objects.create(
            user=self.other, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.patch(f'/api/bookings/{b.pk}/', {'title': 'hack'})
        self.assertEqual(response.status_code, 404)


class ApiBookingActionsTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.room = Room.objects.create(name='R1', capacity=4)
        self.booking = Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        self.client = APIClient()

    def test_cancel_action(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.post(f'/api/bookings/{self.booking.pk}/cancel/')
        self.assertEqual(response.status_code, 200)
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.status, Booking.STATUS_CANCELLED)

    def test_cancel_is_idempotent(self):
        self.client.force_authenticate(user=self.user)
        self.client.post(f'/api/bookings/{self.booking.pk}/cancel/')
        response = self.client.post(f'/api/bookings/{self.booking.pk}/cancel/')
        self.assertEqual(response.status_code, 200)

    def test_destroy_does_soft_delete(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.delete(f'/api/bookings/{self.booking.pk}/')
        self.assertEqual(response.status_code, 204)
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.status, Booking.STATUS_CANCELLED)