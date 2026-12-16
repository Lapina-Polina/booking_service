"""Тесты модели Booking: бизнес-правила, пересечения, конкурентность.

Разделение на два класса принципиально:
  - BookingModelTests(TestCase) — быстрые тесты. Django оборачивает каждый
    тест в транзакцию и откатывает её в конце.
  - BookingConcurrencyTests(TransactionTestCase) — данные коммитятся
    по-настоящему, поэтому их видят другие потоки. Только так можно
    проверить реальную гонку за слот.
"""

from datetime import datetime, time as dtime, timedelta, timezone as dt_timezone

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from bookings.models import Booking, Room

User = get_user_model()


def slot(day_offset=1, hour=12, minute=0):
    """Осознанное локальное время: сегодня + day_offset дней.

    Никаких захардкоженных дат — иначе тест зеленеет на защите и
    краснеет через месяц, когда дата уходит в прошлое.
    """
    target = timezone.localdate() + timedelta(days=day_offset)
    return timezone.make_aware(datetime.combine(target, dtime(hour, minute)))


class BookingModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('u1', password='x')
        self.other = User.objects.create_user('u2', password='x')
        self.room = Room.objects.create(name='R1', capacity=4)
        self.room2 = Room.objects.create(name='R2', capacity=10)

    # ------------------------------------------------------------------
    # Базовые проверки интервала
    # ------------------------------------------------------------------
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

    # ------------------------------------------------------------------
    # Редактирование уже идущей встречи
    # ------------------------------------------------------------------
    def test_edit_title_of_in_progress_meeting_allowed(self):
        b = Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 12), end_time=slot(1, 13))
        Booking.objects.filter(pk=b.pk).update(
            start_time=slot(-1, 12), end_time=slot(-1, 13))
        b.refresh_from_db()
        b.title = 'Уже идёт, правим название'
        b.save()

    # ------------------------------------------------------------------
    # Пересечения по комнате
    # ------------------------------------------------------------------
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

    # ------------------------------------------------------------------
    # Пересечения по пользователю и лимит в день
    # ------------------------------------------------------------------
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

    # ------------------------------------------------------------------
    # Отмена
    # ------------------------------------------------------------------
    def test_cancel_is_idempotent(self):
        b = Booking.objects.create(user=self.user, room=self.room,
            start_time=slot(1, 10), end_time=slot(1, 11))
        b.status = Booking.STATUS_CANCELLED
        b.save(update_fields=['status'])
        b.status = Booking.STATUS_CANCELLED
        b.save(update_fields=['status'])
        self.assertEqual(b.status, Booking.STATUS_CANCELLED)

    # ------------------------------------------------------------------
    # Часовые пояса: локальная дата против UTC
    #
    # Москва = UTC+3. Время подобрано так, чтобы UTC-даты и локальные
    # даты вели себя по-разному — иначе тест ничего не проверяет.
    # ------------------------------------------------------------------
    def test_booking_after_midnight_moscow_is_allowed(self):
        # 02:30-03:30 МСК = 23:30-00:30 UTC предыдущего дня:
        # в UTC это РАЗНЫЕ даты, в Москве — одна. Должно разрешаться.
        start, end = slot(1, 2, 30), slot(1, 3, 30)

        # Стражи: тест валиден только если сдвиг действительно есть.
        self.assertNotEqual(
            start.astimezone(dt_timezone.utc).date(),
            end.astimezone(dt_timezone.utc).date(),
            'UTC-даты должны различаться, иначе тест не проверяет локальную дату',
        )
        self.assertEqual(
            timezone.localtime(start).date(),
            timezone.localtime(end).date(),
        )

        b = Booking.objects.create(user=self.user, room=self.room,
                                   start_time=start, end_time=end)
        self.assertIsNotNone(b.pk)

    def test_booking_crossing_local_midnight_is_rejected(self):
        # 23:30-00:30 МСК: локальные даты разные, UTC — одна.
        # Отклонять надо именно по локальной дате.
        start, end = slot(1, 23, 30), slot(2, 0, 30)

        self.assertNotEqual(
            timezone.localtime(start).date(),
            timezone.localtime(end).date(),
            'локальные даты должны различаться',
        )
        self.assertEqual(
            start.astimezone(dt_timezone.utc).date(),
            end.astimezone(dt_timezone.utc).date(),
            'UTC-даты должны совпадать, иначе тест проверяет не то',
        )

        with self.assertRaises(ValidationError):
            Booking.objects.create(user=self.user, room=self.room,
                                   start_time=start, end_time=end)


class BookingConcurrencyTests(TransactionTestCase):
    """Гонка за слот. Нужен TransactionTestCase, а не TestCase.

    TestCase держит тест в незакоммиченной транзакции. Потоки открывают
    свои соединения и данных родителя не видят — падает с DoesNotExist
    ещё до всяких блокировок. TransactionTestCase коммитит данные
    по-настоящему, поэтому здесь проверяется реальная конкуренция.
    """

    def setUp(self):
        self.user = User.objects.create_user('cu1', password='x')
        self.room = Room.objects.create(name='CR1', capacity=4)

    def test_parallel_booking_same_slot_creates_one(self):
        """Два потока в один слот: одна бронь, второй — ValidationError."""
        import threading
        from django.db import connections
        from bookings.services.booking_service import create_booking

        start = slot(2, 10)
        end = slot(2, 11)

        errors, created = [], []
        barrier = threading.Barrier(2)

        def worker(tag):
            barrier.wait()
            try:
                created.append(
                    create_booking(self.user, self.room, start, end, f't-{tag}').pk
                )
            except ValidationError as exc:
                errors.append(exc)
            finally:
                connections.close_all()

        threads = [threading.Thread(target=worker, args=(t,)) for t in ('A', 'B')]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(len(created), 1, 'должна создаться ровно одна бронь')
        self.assertEqual(len(errors), 1, 'второй поток должен получить ValidationError')

        # Главное: в БД ровно одна запись, а не две «половинки».
        self.assertEqual(
            Booking.objects.filter(room=self.room, status=Booking.STATUS_ACTIVE).count(),
            1,
        )
