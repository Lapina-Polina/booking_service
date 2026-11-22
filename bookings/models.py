import os
from datetime import datetime, time as dtime, timedelta

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone


class Amenity(models.Model):
    """Модель оборудования (например, проектор, маркерная доска)."""
    name = models.CharField('Название', max_length=50, unique=True)
    icon = models.CharField('Иконка (эмодзи)', max_length=10, blank=True, help_text='Например: 📽️ или 📺')

    class Meta:
        verbose_name = 'Оборудование'
        verbose_name_plural = 'Оборудование'
        ordering = ['name']

    def __str__(self):
        return self.name


class Room(models.Model):
    """Модель переговорной комнаты."""
    name = models.CharField('Название', max_length=100, unique=True)
    capacity = models.PositiveSmallIntegerField('Вместимость, чел.', validators=[MinValueValidator(1)])
    location = models.CharField('Расположение', max_length=100, blank=True)
    description = models.TextField('Описание', blank=True)
    image = models.ImageField('Фото', upload_to='rooms/', blank=True, null=True)
    amenities = models.ManyToManyField(Amenity, blank=True, related_name='rooms', verbose_name='Оборудование')

    class Meta:
        ordering = ['capacity', 'name']
        verbose_name = 'Переговорная комната'
        verbose_name_plural = 'Переговорные комнаты'

    def __str__(self):
        return f'{self.name} (до {self.capacity} чел.)'

    def clean(self):
        super().clean()
        if self.image:
            if self.image.size > 5 * 1024 * 1024:
                raise ValidationError({'image': 'Размер изображения не должен превышать 5 МБ.'})
            ext = os.path.splitext(self.image.name)[1].lower()
            if ext not in ['.jpg', '.jpeg', '.png', '.webp']:
                raise ValidationError({'image': 'Поддерживаются только форматы JPG, PNG и WEBP.'})

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)


class Booking(models.Model):
    """Модель бронирования переговорной комнаты."""
    STATUS_ACTIVE = 'active'
    STATUS_CANCELLED = 'cancelled'
    STATUS_CHOICES = [
        (STATUS_ACTIVE, 'Активна'),
        (STATUS_CANCELLED, 'Отменена'),
    ]

    room = models.ForeignKey(
        Room, on_delete=models.CASCADE,
        related_name='bookings', verbose_name='Комната',
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name='bookings', verbose_name='Пользователь',
    )
    title = models.CharField('Название встречи', max_length=200, blank=True)
    start_time = models.DateTimeField('Начало')
    end_time = models.DateTimeField('Окончание')
    status = models.CharField(
        'Статус', max_length=20, choices=STATUS_CHOICES, default=STATUS_ACTIVE,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    reminder_sent_at = models.DateTimeField(
        'Напоминание отправлено', null=True, blank=True,
    )

    class Meta:
        ordering = ['-start_time']
        indexes = [
            models.Index(fields=['room', 'start_time', 'end_time']),
            models.Index(fields=['status', 'start_time']),
            models.Index(fields=['user', 'start_time']),
        ]
        verbose_name = 'Бронирование'
        verbose_name_plural = 'Бронирования'

    def __str__(self):
        return f'{self.room.name} — {self.title or "Встреча"} ({self.start_time:%d.%m %H:%M})'

    def clean(self):
        super().clean()

        if not self.room_id or not self.start_time or not self.end_time:
            return

        start, end = self.start_time, self.end_time
        if timezone.is_naive(start):
            start = timezone.make_aware(start, timezone.get_current_timezone())
        if timezone.is_naive(end):
            end = timezone.make_aware(end, timezone.get_current_timezone())

        if end <= start:
            raise ValidationError({'end_time': 'Время окончания должно быть позже начала.'})

        if (end - start) > timedelta(hours=settings.MAX_BOOKING_HOURS):
            raise ValidationError(
                {'end_time': f'Максимальная длительность — {settings.MAX_BOOKING_HOURS} ч.'}
            )

        # ВАЖНО: сравниваем ЛОКАЛЬНЫЕ даты, а не UTC
        if timezone.localtime(start).date() != timezone.localtime(end).date():
            raise ValidationError({'end_time': 'Бронирование не может пересекать полночь.'})

        # прошедшее время: редактирование уже начавшейся встречи разрешаем
        start_changed = True
        if self.pk:
            old_start = (
                Booking.objects.filter(pk=self.pk)
                .values_list('start_time', flat=True).first()
            )
            if old_start is not None and old_start == start:
                start_changed = False

        if start_changed and start <= timezone.now():
            raise ValidationError({'start_time': 'Нельзя бронировать на прошедшее время.'})

        if self.status == self.STATUS_CANCELLED:
            return

        conflicts = Booking.objects.filter(
            room=self.room, status=self.STATUS_ACTIVE,
            start_time__lt=end, end_time__gt=start,
        ).exclude(pk=self.pk) if self.pk else Booking.objects.filter(
            room=self.room, status=self.STATUS_ACTIVE,
            start_time__lt=end, end_time__gt=start,
        )
        if conflicts.exists():
            raise ValidationError('На это время комната уже забронирована.')

        if self.user_id:
            same_user = Booking.objects.filter(
                user_id=self.user_id, status=self.STATUS_ACTIVE,
                start_time__lt=end, end_time__gt=start,
            )
            if self.pk:
                same_user = same_user.exclude(pk=self.pk)
            if same_user.exists():
                raise ValidationError('Вы уже забронировали другую комнату на это время.')

            local_day = timezone.localtime(start).date()
            day_start = timezone.make_aware(
                datetime.combine(local_day, dtime.min), timezone.get_current_timezone()
            )
            day_end = day_start + timedelta(days=1)

            daily = Booking.objects.filter(
                user_id=self.user_id, status=self.STATUS_ACTIVE,
                start_time__gte=day_start, start_time__lt=day_end,
            )
            if self.pk:
                daily = daily.exclude(pk=self.pk)
            if daily.count() >= settings.MAX_BOOKINGS_PER_DAY:
                raise ValidationError(
                    f'Лимит бронирований на день — {settings.MAX_BOOKINGS_PER_DAY}.'
                )

        # 5. Пересечение для КОМНАТЫ
        conflicts = Booking.objects.filter(
            room=self.room,
            status=self.STATUS_ACTIVE,
            start_time__lt=self.end_time,
            end_time__gt=self.start_time,
        )
        if self.pk:
            conflicts = conflicts.exclude(pk=self.pk)
        if conflicts.exists():
            raise ValidationError('На это время комната уже забронирована.')

        # 6. Пересечение для ПОЛЬЗОВАТЕЛЯ
        if self.user_id:
            user_conflicts = Booking.objects.filter(
                user_id=self.user_id,
                status=self.STATUS_ACTIVE,
                start_time__lt=self.end_time,
                end_time__gt=self.start_time,
            )
            if self.pk:
                user_conflicts = user_conflicts.exclude(pk=self.pk)
            if user_conflicts.exists():
                raise ValidationError('Вы уже забронировали другую комнату на это время.')

            # 7. Лимит броней в день (максимум 3). Считаем по ЛОКАЛЬНОЙ дате
            # (TIME_ZONE), а не UTC — иначе встречи около полуночи попадут
            # в «неправильный» день.
            local_start = timezone.localtime(self.start_time)
            day_start = timezone.make_aware(
                datetime.combine(local_start.date(), dtime.min)
            )
            day_end = day_start + timedelta(days=1)

            daily_bookings = Booking.objects.filter(
                user_id=self.user_id,
                status=self.STATUS_ACTIVE,
                start_time__gte=day_start,
                start_time__lt=day_end,
            )
            if self.pk:
                daily_bookings = daily_bookings.exclude(pk=self.pk)
            if daily_bookings.count() >= 3:
                raise ValidationError('Вы превысили лимит бронирований на этот день (максимум 3).')

    def save(self, *args, **kwargs):
        """
        Вызывает full_clean() для валидации бизнес-правил.

        Исключение: обновление ТОЛЬКО статуса (отмена). Иначе отмена
        уже начавшейся встречи упадёт на проверке «нельзя в прошлом».
        Строгое == {'status'} (а не <=): обновление {'status', 'title'}
        валидируется полностью.
        """
        update_fields = kwargs.get('update_fields')
        if update_fields is not None and set(update_fields) == {'status'}:
            return super().save(*args, **kwargs)
        self.full_clean()
        return super().save(*args, **kwargs)