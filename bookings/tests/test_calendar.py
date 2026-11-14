from datetime import datetime, time as dtime, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from bookings.models import Booking, Room

User = get_user_model()


# ФИКС: Ставим по умолчанию day_offset=1 (завтра), чтобы тесты не падали днем на "прошедшем времени"
def slot(day_offset=1, hour=12):
    target = timezone.localdate() + timedelta(days=day_offset)
    return timezone.make_aware(datetime.combine(target, dtime(hour)))


class CalendarViewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.other = User.objects.create_user('u2', password='x')
        self.staff = User.objects.create_user('staff', password='x', is_staff=True)
        self.room = Room.objects.create(name='R1', capacity=4)

    def test_calendar_renders_grid(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('calendar'))
        self.assertEqual(response.status_code, 200)
        self.assertIn('weeks', response.context)
        self.assertIn('month_label', response.context)

    def test_calendar_navigation_prev_next(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('calendar'), {'month': '2026-05'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.context['prev_month'], '2026-04')
        self.assertEqual(response.context['next_month'], '2026-06')
        self.assertEqual(response.context['current_month'], '2026-05')

    def test_calendar_shows_own_bookings_only_for_regular_user(self):
        target_date = timezone.localdate() + timedelta(days=1)
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
            title='Mine',
        )
        Booking.objects.create(
            user=self.other, room=self.room,
            start_time=slot(1, 14), end_time=slot(1, 15),
            title='Other',
        )
        self.client.login(username='u1', password='x')
        # ФИКС: Передаем месяц, чтобы бронь точно попала в отображаемую сетку
        response = self.client.get(reverse('calendar'), {'month': target_date.strftime('%Y-%m')})
        all_bookings = []
        for week in response.context['weeks']:
            for day in week:
                all_bookings.extend(day['bookings'])
        titles = [b['title'] for b in all_bookings]
        self.assertIn('Mine', titles)
        self.assertNotIn('Other', titles)

    def test_calendar_shows_all_bookings_for_staff(self):
        target_date = timezone.localdate() + timedelta(days=1)
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
            title='Mine',
        )
        Booking.objects.create(
            user=self.other, room=self.room,
            start_time=slot(1, 14), end_time=slot(1, 15),
            title='Other',
        )
        self.client.login(username='staff', password='x')
        response = self.client.get(reverse('calendar'), {'month': target_date.strftime('%Y-%m')})
        all_bookings = []
        for week in response.context['weeks']:
            for day in week:
                all_bookings.extend(day['bookings'])
        titles = [b['title'] for b in all_bookings]
        self.assertIn('Mine', titles)
        self.assertIn('Other', titles)

    def test_regular_user_does_not_see_others_in_data(self):
        """Обычный пользователь не видит чужих броней в bookings_data."""
        target_date = timezone.localdate() + timedelta(days=1)
        Booking.objects.create(
            user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11),
            title='Mine',
        )
        Booking.objects.create(
            user=self.other, room=self.room,
            start_time=slot(1, 14), end_time=slot(1, 15),
            title='Other',
        )
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('calendar'), {'month': target_date.strftime('%Y-%m')})
        users = [b['user'] for b in response.context['bookings_data']]
        self.assertIn('u1', users)
        self.assertNotIn('u2', users)

    def test_invalid_month_falls_back_to_current(self):
        self.client.login(username='u1', password='x')
        response = self.client.get(reverse('calendar'), {'month': 'not-a-month'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.context['current_month'],
            timezone.localdate().strftime('%Y-%m'),
        )