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


def dt_str(dt):
    return timezone.localtime(dt).strftime('%Y-%m-%dT%H:%M')


class RoomListViewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.room = Room.objects.create(name='R1', capacity=4)
        self.room2 = Room.objects.create(name='R2', capacity=10)

    def test_garbage_amenity_id_does_not_500(self):
        """?amenities=abc не должен ронять каталог (ValueError -> 500)."""
        resp = self.client.get("/", {"amenities": "abc"})
        self.assertEqual(resp.status_code, 200)

    def test_get_renders_rooms(self):
        response = self.client.get(reverse('room_list'))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'R1')
        self.assertContains(response, 'R2')

    def test_capacity_filter_small(self):
        response = self.client.get(reverse('room_list'), {'capacity_range': 'small'})
        names = [r.name for r in response.context['rooms']]
        self.assertIn('R1', names)
        self.assertNotIn('R2', names)

    def test_capacity_filter_large(self):
        response = self.client.get(reverse('room_list'), {'capacity_range': 'large'})
        names = [r.name for r in response.context['rooms']]
        self.assertIn('R2', names)
        self.assertNotIn('R1', names)

    def test_invalid_date_shows_warning(self):
        response = self.client.get(reverse('room_list'), {'date': 'not-a-date'})
        self.assertEqual(response.status_code, 200)
        messages = list(response.context['messages'])
        self.assertTrue(any('Некорректный формат' in str(m) for m in messages))

    def test_out_of_range_date_shows_warning(self):
        far = (timezone.localdate() + timedelta(days=60)).strftime('%Y-%m-%d')
        response = self.client.get(reverse('room_list'), {'date': far})
        self.assertEqual(response.status_code, 200)
        messages = list(response.context['messages'])
        self.assertTrue(any('вне доступного диапазона' in str(m) for m in messages))

    def test_post_anonymous_redirects_to_login(self):
        response = self.client.post(reverse('room_list'), {
            'room': self.room.pk, 'title': 'x',
            'start_time': dt_str(slot(1, 10)),
            'end_time': dt_str(slot(1, 11)),
        })
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse('login'), response.url)
        self.assertEqual(Booking.objects.count(), 0)

    def test_post_valid_creates_booking(self):
        self.client.login(username='u1', password='x')
        response = self.client.post(reverse('room_list'), {
            'room': self.room.pk, 'title': 'Standup',
            'start_time': dt_str(slot(1, 10)),
            'end_time': dt_str(slot(1, 11)),
        })
        self.assertEqual(response.status_code, 302)
        self.assertEqual(Booking.objects.count(), 1)
        b = Booking.objects.first()
        self.assertEqual(b.user, self.user)
        self.assertEqual(b.title, 'Standup')

    def test_post_overlap_does_not_create(self):
        self.client.login(username='u1', password='x')
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        response = self.client.post(reverse('room_list'), {
            'room': self.room.pk, 'title': 'x',
            'start_time': dt_str(slot(1, 10, 30)),
            'end_time': dt_str(slot(1, 11, 30)),
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Booking.objects.count(), 1)
        self.assertTrue(response.context['form'].errors)

    def test_post_past_does_not_create(self):
        self.client.login(username='u1', password='x')
        response = self.client.post(reverse('room_list'), {
            'room': self.room.pk, 'title': 'x',
            'start_time': dt_str(slot(-1, 10)),
            'end_time': dt_str(slot(-1, 11)),
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Booking.objects.count(), 0)
        self.assertTrue(response.context['form'].errors)

    def test_search_free_rooms_excludes_busy(self):
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 14), end_time=slot(1, 15),
        )
        tomorrow = (timezone.localdate() + timedelta(days=1)).strftime('%Y-%m-%d')
        response = self.client.get(reverse('room_list'), {
            'date': tomorrow, 'start': '14:00', 'end': '15:00',
        })
        self.assertEqual(response.status_code, 200)
        room_names = [r.name for r in response.context['rooms']]
        self.assertNotIn('R1', room_names)
        self.assertIn('R2', room_names)
        self.assertTrue(response.context['search_time_active'])

    def test_search_free_rooms_includes_unbooked(self):
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        tomorrow = (timezone.localdate() + timedelta(days=1)).strftime('%Y-%m-%d')
        response = self.client.get(reverse('room_list'), {
            'date': tomorrow, 'start': '14:00', 'end': '15:00',
        })
        self.assertEqual(response.status_code, 200)
        room_names = [r.name for r in response.context['rooms']]
        self.assertIn('R1', room_names)
        self.assertIn('R2', room_names)

    def test_partial_booking_shows_free(self):
        """Одна бронь на 10:00-12:00 — комната «Свободна»."""
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 12),
        )
        tomorrow = (timezone.localdate() + timedelta(days=1)).strftime('%Y-%m-%d')
        response = self.client.get(reverse('room_list'), {'date': tomorrow})
        room = next(r for r in response.context['rooms'] if r.name == 'R1')
        self.assertFalse(room.is_busy)

    def test_fully_booked_day_shows_busy(self):
        """8-12, 12-16, 16-20, 20-23 — весь день покрыт, «Занята»."""
        second_user = User.objects.create_user('u2', password='x')
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 8), end_time=slot(1, 12),
        )
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 16), end_time=slot(1, 20),
        )
        Booking.objects.create(
            user=second_user, room=self.room,
            start_time=slot(1, 12), end_time=slot(1, 16),
        )
        Booking.objects.create(
            user=second_user, room=self.room,
            start_time=slot(1, 20), end_time=slot(1, 23),
        )
        tomorrow = (timezone.localdate() + timedelta(days=1)).strftime('%Y-%m-%d')
        response = self.client.get(reverse('room_list'), {'date': tomorrow})
        room = next(r for r in response.context['rooms'] if r.name == 'R1')
        self.assertTrue(room.is_busy)

    def test_full_day_with_gap_shows_free(self):
        """8-12 и 14-18, 18-22 — есть дырки 12-14 и 22-23, «Свободна»."""
        second_user = User.objects.create_user('u2', password='x')
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 8), end_time=slot(1, 12),
        )
        Booking.objects.create(
            user=second_user, room=self.room,
            start_time=slot(1, 14), end_time=slot(1, 18),
        )
        Booking.objects.create(
            user=second_user, room=self.room,
            start_time=slot(1, 18), end_time=slot(1, 22),
        )
        tomorrow = (timezone.localdate() + timedelta(days=1)).strftime('%Y-%m-%d')
        response = self.client.get(reverse('room_list'), {'date': tomorrow})
        room = next(r for r in response.context['rooms'] if r.name == 'R1')
        self.assertFalse(room.is_busy)


class EditBookingViewTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user('owner', password='x')
        self.other = User.objects.create_user('other', password='x')
        self.staff = User.objects.create_user('staff', password='x', is_staff=True)
        self.room = Room.objects.create(name='R1', capacity=4)
        self.room2 = Room.objects.create(name='R2', capacity=10)
        self.booking = Booking.objects.create(
            user=self.owner, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )

    def test_owner_can_get_edit_form(self):
        self.client.login(username='owner', password='x')
        response = self.client.get(reverse('edit_booking', args=[self.booking.pk]))
        self.assertEqual(response.status_code, 200)

    def test_non_owner_gets_404(self):
        self.client.login(username='other', password='x')
        response = self.client.get(reverse('edit_booking', args=[self.booking.pk]))
        self.assertEqual(response.status_code, 404)

    def test_staff_can_edit_any(self):
        self.client.login(username='staff', password='x')
        response = self.client.get(reverse('edit_booking', args=[self.booking.pk]))
        self.assertEqual(response.status_code, 200)

    def test_owner_can_move_to_another_room(self):
        self.client.login(username='owner', password='x')
        response = self.client.post(
            reverse('edit_booking', args=[self.booking.pk]),
            {
                'room': self.room2.pk, 'title': 'Moved',
                'start_time': dt_str(slot(1, 10)),
                'end_time': dt_str(slot(1, 11)),
            },
        )
        self.assertEqual(response.status_code, 302)
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.room, self.room2)
        self.assertEqual(self.booking.title, 'Moved')

    def test_owner_cannot_move_into_conflict(self):
        self.client.login(username='owner', password='x')
        Booking.objects.create(
            user=self.other, room=self.room2,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )
        response = self.client.post(
            reverse('edit_booking', args=[self.booking.pk]),
            {
                'room': self.room2.pk, 'title': 'Moved',
                'start_time': dt_str(slot(1, 10)),
                'end_time': dt_str(slot(1, 11)),
            },
        )
        self.assertEqual(response.status_code, 200)
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.room, self.room)


class CancelBookingViewTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user('owner', password='x')
        self.other = User.objects.create_user('other', password='x')
        self.staff = User.objects.create_user('staff', password='x', is_staff=True)
        self.room = Room.objects.create(name='R1', capacity=4)
        self.booking = Booking.objects.create(
            user=self.owner, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
        )

    def test_owner_cancels(self):
        self.client.login(username='owner', password='x')
        response = self.client.post(reverse('cancel_booking', args=[self.booking.pk]))
        self.assertEqual(response.status_code, 302)
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.status, Booking.STATUS_CANCELLED)

    def test_staff_cancels_any(self):
        self.client.login(username='staff', password='x')
        self.client.post(reverse('cancel_booking', args=[self.booking.pk]))
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.status, Booking.STATUS_CANCELLED)

    def test_non_owner_gets_404(self):
        self.client.login(username='other', password='x')
        response = self.client.post(reverse('cancel_booking', args=[self.booking.pk]))
        self.assertEqual(response.status_code, 404)
        self.booking.refresh_from_db()
        self.assertEqual(self.booking.status, Booking.STATUS_ACTIVE)

    def test_get_method_not_allowed(self):
        self.client.login(username='owner', password='x')
        response = self.client.get(reverse('cancel_booking', args=[self.booking.pk]))
        self.assertEqual(response.status_code, 405)

    def test_ajax_returns_json(self):
        self.client.login(username='owner', password='x')
        response = self.client.post(
            reverse('cancel_booking', args=[self.booking.pk]),
            HTTP_X_REQUESTED_WITH='XMLHttpRequest',
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data['status'], 'success')
        self.assertIn('message', data)

    def test_double_cancel_is_safe(self):
        self.client.login(username='owner', password='x')
        self.client.post(reverse('cancel_booking', args=[self.booking.pk]))
        response = self.client.post(reverse('cancel_booking', args=[self.booking.pk]))
        self.assertIn(response.status_code, (200, 302))