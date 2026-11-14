import os
from datetime import timedelta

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
    # ФИКС: Добавлен валидатор, запрещающий вместимость <= 0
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
        """Валидация загружаемого изображения."""
        super().clean()
        if self.image:
            # Ограничение размера файла до 5 МБ
            if self.image.size > 5 * 1024 * 1024:
                raise ValidationError({'image': 'Размер изображения не должен превышать 5 МБ.'})

            # Ограничение формата файла
            ext = os.path.splitext(self.image.name)[1].lower()
            if ext not in ['.jpg', '.jpeg', '.png', '.webp']:
                raise ValidationError({'image': 'Поддерживаются только форматы JPG, PNG и WEBP.'})

    def save(self, *args, **kwargs):
        # Вызываем валидацию при сохранении (чтобы работало не только в админке, но и в коде)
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

    class Meta:
        ordering = ['-start_time']
        indexes = [
            models.Index(fields=['room', 'start_time', 'end_time']),
            models.Index(fields=['status', 'start_time']),
        ]
        verbose_name = 'Бронирование'
        verbose_name_plural = 'Бронирования'

    def __str__(self):
        return f'{self.room.name} — {self.title or "Встреча"} ({self.start_time:%d.%m %H:%M})'

    def clean(self):
        """
        Комплексная валидация бизнес-правил бронирования.
        Проверяет хронологию, лимиты, пересечения и часовые пояса.
        """
        super().clean()

        if not self.room_id or not self.start_time or not self.end_time:
            return

        # 1. Базовая хронология
        if self.end_time <= self.start_time:
            raise ValidationError({'end_time': 'Время окончания должно быть позже начала.'})

        # 2. Ограничение максимальной длительности (4 часа)
        if (self.end_time - self.start_time) > timedelta(hours=4):
            raise ValidationError({'end_time': 'Максимальная длительность бронирования — 4 часа.'})

        # 3. Запрет на переход через полночь (ломает логику подсчета лимитов за день)
        if self.start_time.date() != self.end_time.date():
            raise ValidationError({'end_time': 'Бронирование не может пересекать полночь.'})

        # 4. Запрет бронирования в прошлом (с нормализацией часовых поясов)
        now = timezone.now()
        start = self.start_time
        if timezone.is_naive(start):
            start = timezone.make_aware(start, timezone.get_current_timezone())

        start_changed = True
        if self.pk:
            old_start = (
                Booking.objects
                .filter(pk=self.pk)
                .values_list('start_time', flat=True)
                .first()
            )
            if old_start is not None:
                # Принудительно нормализуем старую дату к текущему часовому поясу
                if timezone.is_naive(old_start):
                    old_start = timezone.make_aware(old_start, timezone.get_current_timezone())
                if old_start == start:
                    start_changed = False

        # Разрешаем редактировать название/описание уже начавшейся встречи, но не менять время на прошлое
        if start_changed and start <= now:
            raise ValidationError({'start_time': 'Нельзя бронировать на прошедшее время.'})

        if self.status == self.STATUS_CANCELLED:
            return

        # 5. Проверка пересечения времени для КОМНАТЫ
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

        # 6. Проверка пересечения времени для ПОЛЬЗОВАТЕЛЯ (нельзя быть в двух местах одновременно)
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

            # 7. Лимит бронирований в день (максимум 3)
            daily_bookings = Booking.objects.filter(
                user_id=self.user_id,
                status=self.STATUS_ACTIVE,
                start_time__date=self.start_time.date(),
            )
            if self.pk:
                daily_bookings = daily_bookings.exclude(pk=self.pk)
            if daily_bookings.count() >= 3:
                raise ValidationError('Вы превысили лимит бронирований на этот день (максимум 3).')

    def save(self, *args, **kwargs):
        """
        Переопределяем сохранение для вызова валидации.
        ФИКС: Пропускаем full_clean при обновлении только статуса (например, при отмене).
        Иначе система не даст отменить бронь, которая уже началась в прошлом (падало с 500 ошибкой).
        """
        update_fields = kwargs.get('update_fields')
        if update_fields and set(update_fields) <= {'status'}:
            return super().save(*args, **kwargs)

        self.full_clean()
        return super().save(*args, **kwargs)