<div align="center">

# CORE — система бронирования переговорных комнат

**Django 6 · PostgreSQL 16 · REST API · Docker**

[![CI](https://github.com/Lapina-Polina/booking_service/actions/workflows/ci.yml/badge.svg)](https://github.com/Lapina-Polina/booking_service/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.12-3776AB?logo=python&logoColor=white)
![Django](https://img.shields.io/badge/Django-6.1-0C4B33?logo=django&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Tests](https://img.shields.io/badge/tests-81%20passed-success)
![License](https://img.shields.io/badge/license-MIT-blue)

Веб-приложение для управления переговорными пространствами: поиск свободной комнаты, бронирование, календарь занятости и отчётность.
Главный акцент — целостность данных при одновременных бронированиях.

[Возможности](#возможности) · [Как решается главная проблема](#как-решается-главная-проблема) · [Быстрый старт](#быстрый-старт) · [API](#rest-api) · [Тестирование](#тестирование)

</div>

---

## Как решается главная проблема

Забронировать переговорку просто, пока два сотрудника не нажали «Забронировать» в одну и ту же секунду.
CORE защищает слот на трёх уровнях, и каждый делает своё:

| Уровень | Что делает | Где |
|---|---|---|
| `select_for_update` | сериализует конкурентные запросы: второй ждёт коммита первого | `services/booking_service.py` |
| `ExclusionConstraint` | окончательная гарантия в БД: пересечение не вставится физически | миграция `0005` |
| `Booking.clean()` | быстрая обратная связь пользователю и все бизнес-правила | `models.py` |

Блокируются **две** строки — пользователь и комната, в фиксированном порядке `user → sorted(rooms)`:

- комната ловит пересечения по расписанию;
- пользователь — правила «не более 3 броней в день» и «не в двух комнатах одновременно»,
  которые constraint поймать не может: у броней разный `room_id`;
- фиксированный порядок блокировок исключает дедлок двух встречных запросов.

```python
@transaction.atomic
def create_booking(user, room, start_time, end_time, title=None):
    _lock(user.pk, room.pk)                 # user -> room, без дедлоков
    try:
        with transaction.atomic():          # savepoint: ловим IntegrityError, не ломая транзакцию
            return Booking.objects.create(  # save() -> full_clean() -> бизнес-правила
                user=user, room=room,
                start_time=start_time, end_time=end_time,
                title=title or "", status=Booking.STATUS_ACTIVE,
            )
    except IntegrityError as exc:
        if _sqlstate(exc) == '23P01':       # exclusion_violation
            raise ValidationError('Этот слот только что заняли. Выберите другое время.')
        raise
```

```sql
ALTER TABLE bookings_booking
ADD CONSTRAINT booking_no_overlap
EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(start_time, end_time) WITH &&
) WHERE (status = 'active');
```

Требуется расширение `btree_gist` — создаётся в `docker/postgres-init/01-extensions.sql`.

> **SQLite vs PostgreSQL.** На SQLite `ExclusionConstraint` не создаётся: тесты `test_exclusion.py`
> пропускаются, остаётся только прикладная проверка. При `DEBUG=0` без `POSTGRES_HOST`
> приложение не стартует, в dev — печатает `RuntimeWarning`.

---

<div align="center">

<img src="docs/demo-race.gif" width="85%" alt="demo_race: два потока на один слот, создаётся ровно одна бронь">

*`demo_race` — два потока бьют в один слот: одна бронь создана, вторая отклонена*

</div>

## Возможности

**Комнаты**
Каталог с фото, вместимостью, расположением и оборудованием · фильтры по вместимости и удобствам · поиск свободных на интервал.

**Бронирования**
Создание, редактирование (в том числе перенос в другую комнату), отмена через soft delete · автоматическая проверка бизнес-правил · email-подтверждение после коммита · идемпотентные напоминания за 15 минут.

**Календарь**
Сетка по месяцам с навигацией · staff видит все брони и названия, пользователь — свои · в дневной ленте чужие встречи отображаются как «Занято».

**Отчётность**
Статистика загрузки комнат за месяц · экспорт CSV (`utf-8-sig`, `;`) — открывается в русском Excel без настройки.

**Дополнительно**
Авторизация и регистрация · роли (staff) · REST API + JWT · throttling (веб-логин — 5 попыток / 5 мин, `/api/token/` — 5/мин) · OpenAPI и Swagger UI · `/healthz/` для Docker · ссылка «добавить в Google Calendar» · админка Django.

---

## Интерфейс

<div align="center">

<img src="docs/screenshot-main.png" width="49%">
<img src="docs/screenshot-calendar.png" width="49%">

*Главная страница и календарь занятости*

<img src="docs/screenshot-rooms.png" width="49%">
<img src="docs/screenshot-form.png" width="49%">

*Каталог с фильтрами и создание брони*

<img src="docs/screenshot-schedule.png" width="49%">
<img src="docs/screenshot-report.png" width="49%">

*Расписание дня и отчёт по загрузке*

<img src="docs/screenshot-gallery.png" width="49%">
<img src="docs/screenshot-auth.png" width="49%">

*Фотогалерея комнат и вход в систему*

</div>

### Мобильная версия

<div align="center">

<img src="docs/screenshot-mobile-1.png" width="24%">
<img src="docs/screenshot-mobile-2.png" width="24%">
<img src="docs/screenshot-mobile-3.png" width="24%">
<img src="docs/screenshot-mobile-4.png" width="24%">

*Главная · Календарь · Создание брони · «Сегодня»: шкала дня и фильтры*

</div>

---

## Бизнес-правила

| Правило | Описание |
|---|---|
| Отсутствие пересечений | одна комната — максимум одно активное бронирование на интервал |
| Длительность | не более 4 часов |
| Прошедшее время | нельзя бронировать в прошлом (редактирование идущей встречи разрешено) |
| Границы суток | бронь не может пересекать полночь по локальному времени |
| Лимит пользователя | не более 3 броней в день по локальной дате (`Europe/Moscow`) |
| Одновременные встречи | пользователь не может быть в двух комнатах сразу |
| Редактирование | сама изменяемая бронь исключается из проверок |
| Отмена | отменённые брони не блокируют интервал и не попадают в отчёты |

Все правила живут в `Booking.clean()` — одном месте для web, API и management-команд.
Он вызывается из `ModelForm.is_valid()`, `BookingSerializer.validate()` и `Booking.save() → full_clean()`.
Сервисный слой проверки не дублирует — только транзакции, блокировки и перевод ошибки БД в `ValidationError` (400, а не 500).

---

## Соответствие ТЗ

| Требование | Реализация |
|---|---|
| Просмотр списка комнат | каталог + фильтры, `views/room_views.py`, `GET /api/rooms/` |
| Создание бронирования | форма + `POST /api/bookings/`, `services/booking_service.py` |
| Изменение и отмена | `edit_booking`, `cancel_booking` (soft delete, идемпотентна) |
| Проверка пересечений | `Booking.clean()` + `select_for_update` + `ExclusionConstraint` |
| Календарь бронирования | `views/calendar_views.py`, сетка месяца |
| Поиск свободных комнат | `availability_service`, `GET /api/rooms/?date=&start=&end=` |
| Хранение пользователей и броней | Django ORM, `Booking`, `Room`, `Amenity` |
| Отчёты по использованию | `selectors/report_selectors.py`, `/report/` |
| Авторизация, роли | `views/auth_views.py`, staff-доступ |
| Уведомления | `signals.py` (`transaction.on_commit`), `send_reminders` |
| Интеграция с календарём | `add_to_google_calendar` — ссылка на предзаполненное событие |
| Статистика, экспорт | `report_selectors`, CSV `utf-8-sig;` |

---

## Технологический стек

| Компонент | Технологии |
|---|---|
| Язык | Python 3.12 |
| Backend | Django 6.1 |
| REST API | Django REST Framework 3.18, SimpleJWT 5.3 |
| OpenAPI | drf-spectacular |
| БД | PostgreSQL 16 (+ `btree_gist`) |
| Стили / интерактив | CSS, JavaScript (без фреймворков) |
| Production | Gunicorn 23, Nginx 1.27, WhiteNoise |
| Контейнеризация | Docker, Docker Compose |
| Тестирование | Django TestCase, TransactionTestCase |

---

## Архитектура

CQRS-lite: `selectors/` — только чтение, `services/` — только запись. Бизнес-логика не в HTTP-обработчиках.

```
booking_service/
├── bookings/
│   ├── api/                  # DRF: serializers, views, throttles, urls
│   ├── selectors/            # чтение: booking, room, report, dayrail
│   ├── services/             # запись: booking_service, availability_service
│   ├── views/                # HTTP: room, booking, calendar, report, auth, health
│   ├── management/commands/  # send_reminders, demo_race
│   ├── tests/                # 81 тест
│   ├── migrations/           # 0001–0009
│   ├── models.py             # Room, Booking, Amenity — все правила в Booking.clean()
│   ├── forms.py · signals.py · admin.py · urls.py
│   ├── static/bookings/      # CSS, JS, изображения
│   └── templates/bookings/   # Django-шаблоны
├── config/                   # settings, urls, wsgi, asgi
├── docker/postgres-init/     # 01-extensions.sql, 02-app-user.sql
├── docs/                     # скриншоты, TROUBLESHOOTING.md
├── Dockerfile · docker-compose.yml · nginx.conf · entrypoint.sh
└── requirements.txt
```

**Ключевые решения**

- `transaction.on_commit()` — письмо не уйдёт о брони, которая откатилась.
- `reminder_sent_at` — идемпотентность напоминаний; при ошибке поле не ставится, попытка повторится.
- Отчёты считаются в Python с клиппингом по границам периода — одинаковый результат на SQLite и PostgreSQL.
- Чужой объект → 404, а не 403: существование чужой брони не раскрывается.

---

## Быстрый старт

```bash
git clone https://github.com/Lapina-Polina/booking_service.git
cd booking_service
cp .env.example .env
docker compose up -d --build
docker compose exec web python manage.py createsuperuser
docker compose exec web python manage.py loaddata rooms.json
```

| Ресурс | Адрес |
|---|---|
| Веб-приложение | http://localhost/ |
| Админка | http://localhost/admin/ |
| REST API | http://localhost/api/ |
| Swagger UI | http://localhost/api/docs/ |
| Health-check | http://localhost/healthz/ |

Требуется только Docker и Docker Compose v2 — Python и PostgreSQL на хосте не нужны.

**Запуск на PostgreSQL с хоста** (для отладки в IDE):

```bash
cp .env.example .env   # и выставьте POSTGRES_HOST=localhost
docker compose up -d db
python manage.py migrate
python manage.py runserver
```

**Демонстрация конкурентности** (только PostgreSQL):

```bash
docker compose exec web python manage.py demo_race
```

Два параллельных запроса на один слот: создаётся ровно одна бронь, второй получает отказ.

### Настройка окружения

| Переменная | Назначение | Пример |
|---|---|---|
| `DJANGO_SECRET_KEY` | секретный ключ Django | сгенерированное значение |
| `DJANGO_DEBUG` | режим отладки | `1` / `0` |
| `DJANGO_ALLOWED_HOSTS` | разрешённые хосты | `localhost,127.0.0.1` |
| `DJANGO_USE_HTTPS` | secure cookies, HSTS, SSL-редирект | `0` / `1` |
| `DJANGO_HSTS_SECONDS` | HSTS TTL | `0` / `31536000` |
| `POSTGRES_HOST` | хост БД (пусто → SQLite) | `db` / `localhost` |
| `POSTGRES_*` | БД, пользователь, пароль, порт | `booking` |
| `EMAIL_BACKEND` | бэкенд почты | `console` / `smtp.EmailBackend` |
| `MAX_BOOKING_HOURS` | лимит длительности | `4` |
| `MAX_BOOKINGS_PER_DAY` | лимит броней в день | `3` |

⚠️ `DJANGO_USE_HTTPS=1` без TLS-терминатора даёт бесконечный редирект 301. Для локального запуска — `0`.

---

## REST API

| Метод | Endpoint | Назначение | Права |
|---|---|---|---|
| GET | `/api/rooms/` | список комнат (+ фильтры, поиск свободных) | аноним |
| GET | `/api/bookings/` | список броней | авторизованный |
| POST | `/api/bookings/` | создать бронь | авторизованный |
| PATCH | `/api/bookings/<id>/` | изменить | владелец / staff |
| DELETE | `/api/bookings/<id>/` | отменить (soft) | владелец / staff |
| POST | `/api/bookings/<id>/cancel/` | отменить идемпотентно | владелец / staff |
| POST | `/api/token/` | JWT (throttle 5/мин) | — |
| POST | `/api/token/refresh/` | обновить access | — |
| GET | `/api/schema/` · `/api/docs/` | OpenAPI · Swagger UI | публично |

```bash
curl -X POST http://localhost/api/token/ \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "admin"}'

curl http://localhost/api/bookings/ -H "Authorization: Bearer <ACCESS_TOKEN>"
```

Ошибка бизнес-логики → 400 с привязкой к полю:

```json
{"start_time": ["Нельзя бронировать на прошедшее время."]}
```

Поиск свободных комнат: `GET /api/rooms/?date=2026-12-20&start=10:00&end=12:00&capacity_min=6&amenities=1,3`

---

## Тестирование

81 тест в `bookings/tests/`. На PostgreSQL:

```bash
docker compose run --rm web python manage.py test bookings.tests -v 2
```

```
Ran 81 tests in 58s
OK
```

На SQLite часть тестов пропускается (`skipped=2`) — это тесты `ExclusionConstraint`.

| Область | Что проверяется |
|---|---|
| Модели | интервалы, лимиты, пересечения по комнате и пользователю, таймзона (МСК vs UTC) |
| Конкурентность | `TransactionTestCase` + два потока на один слот → ровно одна бронь |
| PostgreSQL | `ExclusionConstraint` в обход Python-валидации (`bulk_create`) |
| Views | сценарии: форма, поиск, редактирование, отмена, права |
| REST API | CRUD, права, JWT, throttling, коды ошибок |
| Календарь, отчёты | сетка, навигация, видимость, CSV, границы периода |
| Уведомления | отправка письма только после коммита |

---

## Безопасность

- Сессионная аутентификация (web) и JWT (API: access 1 ч, refresh 7 дней).
- CSRF-защита форм, чужой объект → 404.
- Throttling: веб-логин — 5 неудачных попыток за 5 мин на IP (`X-Forwarded-For`), `/api/token/` — 5/мин, аноним 30/мин, авторизованный 120/мин.
- Секреты только через env, `.env` не коммитится; при `DEBUG=0` плейсхолдеры и короткий `SECRET_KEY` считаются ошибкой конфигурации.
- Минимальные привилегии БД: приложение работает под `booking`, не под `postgres`.
- `manage.py check --deploy` чист при `DJANGO_DEBUG=0`, `DJANGO_USE_HTTPS=1`, `DJANGO_HSTS_SECONDS=3600`.
- Пароли — стандартный хешер Django. Приватность: чужие названия встреч → «Занято».

---

## Ключевые решения и почему так

- **Слои `services/` и `selectors/`** — запись и чтение разделены: бизнес-операции с блокировками не смешиваются с выборками, логику можно тестировать без HTTP.
- **Правила в `Booking.clean()`** — одна точка правды: и форма, и API, и сервис проходят одни и те же проверки, дублирования нет.
- **`ExclusionConstraint` вместо проверки в Python** — «проверим, что пересечений нет» не работает при гонке: два запроса успевают прочитать состояние до записи. Ограничение в БД снимает вопрос на уровне движка; `demo_race` показывает это на двух потоках.
- **Порядок блокировок `user` → `sorted(rooms)`** — фиксированный порядок исключает дедлок, когда два пользователя бронируют пересекающиеся наборы комнат.
- **`FileBasedCache` для счётчиков** — корректен для одного хоста; при горизонтальном масштабировании нужен общий бэкенд (Redis), иначе лимиты считаются отдельно на каждом инстансе.
- **Хешированные имена статики + `immutable`** — файл меняется вместе с именем, поэтому `Cache-Control: max-age=31536000, immutable` безопасен и убирает повторные запросы.
- **Троттлинг по IP, а не по пользователю** — до аутентификации пользователя ещё нет; ключ строится из `X-Forwarded-For`, который приходит от nginx.

---

## Известные ограничения

- Консольный email-бэкенд в dev; для реальной отправки — SMTP через `.env`.
- Напоминания требуют внешнего планировщика (cron / systemd timer, раз в 15 минут).
- Google Calendar — только предзаполнение события, двусторонней синхронизации нет.
- `ExclusionConstraint` и `btree_gist` — только PostgreSQL; на SQLite действует прикладная проверка.
- Троттлинг считается по IP: за общим прокси или NAT несколько клиентов делят один лимит.
- Счётчики лимитов лежат в `FileBasedCache` (локальный диск); при нескольких инстансах приложения нужен общий бэкенд, например Redis.
- `/admin/` и `/api/docs/` открыты на стандартных путях; для публичного продакшена их стоит ограничить.
- Отчётная агрегация в Python: при десятках тысяч строк стоит `iterator(chunk_size=...)`.

---

## Лицензия

MIT — см. [LICENSE](LICENSE).

Учебный проект в рамках VK Education Projects.
