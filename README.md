# CORE — система бронирования переговорных комнат

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.12-blue)
![Django](https://img.shields.io/badge/Django-6.1-0C4B33)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED)

Веб-приложение для управления переговорными пространствами: поиск свободных комнат,
создание и изменение броней, календарь занятости, отчётность по загрузке.

Проект сделан на Django + PostgreSQL. Основной акцент — **целостность расписания
при одновременных запросах**: два сотрудника не смогут занять один слот, даже если
нажали «Забронировать» в одну и ту же секунду.

<p align="center">
  <img src="docs/screenshot-main.png" width="49%" alt="Главная страница CORE">
  <img src="docs/screenshot-calendar.png" width="49%" alt="Календарь занятости">
</p>

---

## Как решается главная проблема

Бронирование переговорки кажется простой задачей — до момента, когда два запроса
одновременно проверяют слот, оба видят «свободно» и оба вставляют запись.
Защита построена на трёх уровнях, у каждого своя роль:

| Уровень | Механизм | Что даёт |
|---|---|---|
| Транзакция | `select_for_update()` на строках **пользователя и комнаты** | сериализует конкурентные запросы: второй ждёт коммита первого |
| База данных | `ExclusionConstraint` (`tstzrange && tstzrange`) | окончательная гарантия: пересечение не попадёт в БД ни при каком коде |
| Приложение | `Booking.clean()` → `full_clean()` | понятная ошибка пользователю до обращения к БД |

Блокируются две строки, а не одна:

- **комната** — ловит пересечения по слоту (и дублирует constraint);
- **пользователь** — правила «не более 3 броней в день» и «не быть в двух комнатах
  одновременно» constraint поймать не может: `room_id` у броней разный.

Порядок блокировок фиксирован — `user → sorted(rooms)`, иначе два встречных запроса
дают дедлок.

```python
@transaction.atomic
def create_booking(user, room, start_time, end_time, title=None):
    _lock(user.pk, room.pk)          # user → room, фиксированный порядок
    try:
        with transaction.atomic():   # savepoint: ловим IntegrityError, не ломая транзакцию
            return Booking.objects.create(
                user=user, room=room,
                start_time=start_time, end_time=end_time,
                title=title or "", status=Booking.STATUS_ACTIVE,
            )
    except IntegrityError as exc:
        translated = _as_validation_error(exc)   # SQLSTATE 23P01 → ValidationError
        if translated is None:
            raise
        raise translated from exc
```

`savepoint` обязателен: после `IntegrityError` транзакция PostgreSQL переходит в
состояние abort, и любой следующий запрос падает. Вложенный `atomic()` позволяет
перевести ошибку в `ValidationError` (HTTP 400), а не в 500.

Constraint в БД:

```sql
ALTER TABLE bookings_booking
ADD CONSTRAINT booking_no_overlap
EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(start_time, end_time) WITH &&
) WHERE (status = 'active');
```

Требует расширения `btree_gist` — создаётся init-скриптом
`docker/postgres-init/01-extensions.sql`.

> **SQLite vs PostgreSQL.** На SQLite `ExclusionConstraint` не создаётся, тесты
> `test_exclusion.py` пропускаются (`connection.vendor != 'postgresql'`), а защита
> остаётся только прикладной. Для полного прогона нужен PostgreSQL. При `DEBUG=0`
> без `POSTGRES_HOST` приложение не стартует — чтобы «зелёные тесты на SQLite»
> не создавали ложного впечатления.

---

## Возможности

**Комнаты**
- каталог с фото, вместимостью, расположением, оборудованием;
- фильтры по вместимости и оборудованию;
- поиск свободных комнат на дату и интервал.

**Бронирования**
- создание, редактирование (в том числе перенос в другую комнату), отмена (soft delete);
- бизнес-правила в одном месте — `Booking.clean()`;
- email-подтверждение через `transaction.on_commit()` — письмо не уйдёт о брони,
  которая откатилась;
- идемпотентные напоминания за 15 минут (`reminder_sent_at`).

**Календарь**
- сетка месяца с навигацией ← →;
- пользователь видит свои брони, staff — все;
- в дневной ленте комнат чужие встречи показываются как «Занято».

**Отчётность**
- статистика использования комнат за месяц (количество броней, часы);
- экспорт CSV (`utf-8-sig`, разделитель `;`) — открывается в русском Excel.

**Дополнительно**
- авторизация, регистрация, восстановление пароля;
- роли: обычный пользователь / staff;
- REST API + JWT (SimpleJWT), throttling на `/api/token/` — 5/мин;
- OpenAPI-схема и Swagger UI (`/api/docs/`);
- health-check `/healthz/` для Docker;
- ссылка на предзаполненное событие Google Calendar;
- админ-панель Django.

---

## Интерфейс

<p align="center">
  <img src="docs/screenshot-rooms.png" width="49%" alt="Каталог переговорных комнат">
  <img src="docs/screenshot-form.png" width="49%" alt="Создание бронирования">
</p>
<p align="center"><sub><b>Слева:</b> каталог комнат с фильтрами · <b>Справа:</b> форма бронирования</sub></p>

<p align="center">
  <img src="docs/screenshot-schedule.png" width="49%" alt="Расписание дня">
  <img src="docs/screenshot-edit.png" width="49%" alt="Редактирование брони">
</p>
<p align="center"><sub><b>Слева:</b> расписание дня, чужие встречи — «Занято» · <b>Справа:</b> редактирование брони</sub></p>

<p align="center">
  <img src="docs/screenshot-report.png" width="49%" alt="Отчёт по загрузке комнат">
  <img src="docs/screenshot-gallery.png" width="49%" alt="Фотогалерея комнат">
</p>
<p align="center"><sub><b>Слева:</b> отчёт по загрузке комнат + экспорт CSV · <b>Справа:</b> фотогалерея</sub></p>

<p align="center">
  <img src="docs/screenshot-auth.png" width="49%" alt="Вход в систему">
</p>
<p align="center"><sub>Вход и регистрация</sub></p>

### Мобильная версия

<p align="center">
  <img src="docs/screenshot-mobile.png" width="26%" alt="Мобильная версия">
</p>

---

## Соответствие требованиям ТЗ

| Требование | Реализация | Где |
|---|---|---|
| Просмотр списка переговорных комнат | каталог, фильтры, карточки с фото | `views/room_views.py`, `GET /api/rooms/` |
| Создание нового бронирования | форма + API, единый сервис | `services/booking_service.create_booking` |
| Изменение и отмена бронирований | edit + soft delete, идемпотентная отмена | `update_booking`, `cancel_booking` |
| Проверка пересечения интервалов | `clean()` + `select_for_update` + `ExclusionConstraint` | `models.py`, миграция `0005` |
| Отображение календаря бронирования | сетка месяца, навигация | `views/calendar_views.py`, `calendar.html` |
| Поиск свободных переговорных комнат | фильтр по занятости на интервал | `selectors.get_busy_room_ids`, `GET /api/rooms/?date=…` |
| Хранение информации о пользователях и бронях | Django ORM, `Booking`, `Room`, `Amenity` | `models.py` |
| Формирование отчётов по использованию | агрегация за месяц + CSV | `selectors/report_selectors.py`, `views/report_views.py` |
| Доп.: система авторизации | логин, регистрация, сброс пароля | `views/auth_views.py` |
| Доп.: роли сотрудников и администраторов | `is_staff` | `_get_user_bookings()`, `get_queryset()` API |
| Доп.: уведомления о предстоящих встречах | email + `send_reminders` | `signals.py`, `management/commands/send_reminders.py` |
| Доп.: интеграция с календарём | ссылка на событие Google Calendar | `views/booking_views.add_to_google_calendar` |
| Доп.: статистика использования | отчёт по комнатам за месяц | `selectors/report_selectors.py` |
| Доп.: экспорт отчётов в CSV | UTF-8 BOM, `;` | `views/report_views.py` |

---

## Бизнес-правила

| Правило | Описание |
|---|---|
| Отсутствие пересечений | одна комната — максимум одна активная бронь на интервал |
| Длительность | не более 4 часов (`MAX_BOOKING_HOURS`) |
| Прошедшее время | нельзя бронировать в прошлом; правка идущей встречи разрешена |
| Полночь | бронь не может пересекать полночь (сравнение по локальной дате) |
| Лимит в день | не более 3 броней в день (`MAX_BOOKINGS_PER_DAY`), по локальной дате |
| Две комнаты сразу | пользователь не может быть в двух комнатах в одно время |
| Редактирование | сама редактируемая бронь исключается из проверок |
| Отмена | отменённые брони не блокируют интервал |

Все правила живут в `Booking.clean()` и вызываются из `ModelForm.is_valid()`,
`BookingSerializer.validate()` и `Booking.save()` → `full_clean()`. Сервисный слой
проверки не дублирует — только транзакции и блокировки.

---

## Стек

| Компонент | Технологии |
|---|---|
| Язык | Python 3.12 |
| Backend | Django 6.1 |
| REST API | Django REST Framework 3.18, SimpleJWT 5.3 |
| OpenAPI | drf-spectacular |
| БД | PostgreSQL 16 |
| Фронтенд | Django Templates, CSS, JavaScript |
| Статика | WhiteNoise + Nginx 1.27 |
| WSGI | Gunicorn 23 |
| Контейнеризация | Docker, Docker Compose |
| Тесты | Django TestCase / TransactionTestCase (80 тестов) |

---

## Архитектура

```
booking_service/
├── bookings/
│   ├── api/                     # REST API: serializers, views, throttles, urls
│   ├── fixtures/                # rooms.json, amenities.json
│   ├── management/commands/     # send_reminders.py, demo_race.py
│   ├── migrations/              # 0001–0009
│   ├── selectors/               # только чтение: booking, report, room, dayrail
│   ├── services/                # только запись: booking_service, availability_service
│   ├── views/                   # тонкие HTTP-обработчики
│   ├── tests/                   # 80 тестов
│   ├── static/bookings/         # CSS, JS, изображения
│   ├── templates/bookings/      # шаблоны
│   ├── admin.py  apps.py  forms.py  models.py  signals.py  urls.py
├── config/                      # settings.py, urls.py, wsgi.py, asgi.py
├── docker/postgres-init/        # 01-extensions.sql (btree_gist), 02-app-user.sql
├── docs/                        # скриншоты, TROUBLESHOOTING.md
├── docker-compose.yml           # nginx + web + db (+ reminders)
├── Dockerfile  entrypoint.sh  nginx.conf
├── requirements.txt  manage.py  README.md
```

Принципы:

- **CQRS-lite** — `selectors/` только читают, `services/` только пишут.
- **Один источник правды** — бизнес-правила в `Booking.clean()`.
- **Тонкие вьюхи** — разбор запроса, вызов сервиса, ответ.
- **События после коммита** — уведомления через `transaction.on_commit()`.

---

## Быстрый старт

Нужны только Git, Docker и Docker Compose v2.

```bash
git clone https://github.com/Lapina-Polina/booking_service.git
cd booking_service
cp .env.example .env
docker compose up -d --build
docker compose exec web python manage.py createsuperuser
```

Приложение — http://localhost/ · админка — http://localhost/admin/ ·
API — http://localhost/api/ · Swagger — http://localhost/api/docs/

Демо-данные (опционально, на чистой БД):

```bash
docker compose exec web python manage.py loaddata rooms.json
docker compose exec web python manage.py loaddata amenities.json
```

### Запуск на PostgreSQL с хоста

```bash
cp .env.postgres.example .env
docker compose up -d db
python manage.py migrate
python manage.py runserver
```

### Переменные окружения

| Переменная | Назначение | Пример |
|---|---|---|
| `DJANGO_SECRET_KEY` | секретный ключ Django | сгенерированное значение |
| `DJANGO_DEBUG` | режим отладки | `1` / `0` |
| `DJANGO_ALLOWED_HOSTS` | разрешённые хосты | `localhost,127.0.0.1` |
| `DJANGO_USE_HTTPS` | HTTPS-редиректы и secure cookies | `0` / `1` |
| `DJANGO_HSTS_SECONDS` | HSTS TTL (0 — выключен) | `0` |
| `POSTGRES_HOST` | хост БД (пусто — SQLite) | `db` / `localhost` |
| `POSTGRES_PORT` | порт БД | `5432` |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | доступ к БД | `booking` |
| `EMAIL_BACKEND` | бэкенд почты | `console` / `smtp.EmailBackend` |
| `MAX_BOOKING_HOURS` | максимальная длительность | `4` |
| `MAX_BOOKINGS_PER_DAY` | лимит броней в день | `3` |

Production-чек-лист: сгенерировать `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=0`, указать
домен в `DJANGO_ALLOWED_HOSTS`, заменить дефолтный пароль PostgreSQL, настроить SMTP,
включить `DJANGO_USE_HTTPS=1` (после TLS-терминатора) и затем `DJANGO_HSTS_SECONDS`.

---

## REST API

Префикс — `/api/`.

| Метод | Endpoint | Назначение | Права |
|---|---|---|---|
| GET | `/api/rooms/` | список комнат, фильтры, поиск свободных | аноним |
| GET | `/api/bookings/` | список броней | авторизованный |
| POST | `/api/bookings/` | создать бронь | авторизованный |
| PATCH | `/api/bookings/<id>/` | изменить | владелец / staff |
| DELETE | `/api/bookings/<id>/` | отменить (soft) | владелец / staff |
| POST | `/api/bookings/<id>/cancel/` | отменить идемпотентно | владелец / staff |
| POST | `/api/token/` | JWT | rate limit 5/мин |
| POST | `/api/token/refresh/` | обновить access | — |
| GET | `/api/schema/` | OpenAPI-схема | публичный |
| GET | `/api/docs/` | Swagger UI | публичный |
| GET | `/healthz/` | health-check | публичный |

```bash
curl -X POST http://localhost/api/token/ \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "admin"}'

curl http://localhost/api/bookings/ -H "Authorization: Bearer <ACCESS_TOKEN>"
```

Нарушение правил → `400` с описанием по полям:

```json
{
  "start_time": ["Нельзя бронировать на прошедшее время."]
}
```

Конкурентный конфликт (слот заняли между проверкой и INSERT) → `400` с общей
ошибкой; финально ловится `ExclusionConstraint` и переводится сервисом.

---

## Тестирование

```bash
docker compose run --rm web python manage.py test bookings.tests -v 2
```

80 тестов: модели и бизнес-правила, пересечения, лимиты, часовые пояса, views,
REST API, JWT и throttling, сигналы, календарь, отчёты и CSV, приватность,
health-check, `ExclusionConstraint`.

Два теста на constraint пропускаются без PostgreSQL (на SQLite их нет физически).
На PostgreSQL проходят все, включая конкурентный:

```
bookings.tests.test_models.BookingConcurrencyTests
    .test_parallel_booking_same_slot_creates_one ... ok
```

### Демонстрация гонки руками

```bash
docker compose exec web python manage.py demo_race
```

Два параллельных запроса на один слот: один создаёт бронь, второй получает отказ.
Требует PostgreSQL.

---

## Безопасность

- сессии для web, JWT для API (access 1 ч, refresh 7 дней);
- CSRF-защита форм;
- чужой объект → `404`, а не `403` (не раскрываем существование);
- валидация на уровне модели + целостность на уровне БД;
- rate limiting: логин 5/мин, аноним 30/мин, пользователь 120/мин;
- минимальные привилегии в БД: приложение работает под ролью `booking`, не `postgres`;
- секреты в env: `.env` не коммитится, `.env.example` проверяется на плейсхолдеры;
- HTTPS-режим через `DJANGO_USE_HTTPS` (secure cookies, HSTS, SSL-редирект);
- приватность: чужие названия встреч → «Занято».

---

## Известные ограничения

- консольный email-бэкенд в dev, для реальной отправки — SMTP через `.env`;
- напоминания требуют планировщика: `*/15 * * * * python manage.py send_reminders`;
- Google Calendar — только ссылка на событие, двусторонней синхронизации нет;
- `ExclusionConstraint` и `btree_gist` — только PostgreSQL;
- отчётная агрегация в Python: при десятках тысяч строк стоит `iterator(chunk_size=…)`
  или `Sum(interval)` с пометкой «PostgreSQL-only».

Проблемы запуска и их решения — в [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

---

## Лицензия

MIT — см. [LICENSE](LICENSE).
