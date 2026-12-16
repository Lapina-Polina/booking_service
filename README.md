# CORE — система бронирования переговорных комнат

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](#license)
[![Python](https://img.shields.io/badge/python-3.12-blue.svg)](https://www.python.org/downloads/)
[![Django](https://img.shields.io/badge/django-6.1-092E20.svg)](https://www.djangoproject.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791.svg)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/docker-compose-2496ED.svg)](https://docs.docker.com/compose/)
![CI](https://github.com/Lapina-Polina/booking_service/actions/workflows/ci.yml/badge.svg)

**CORE** — веб-приложение для централизованного управления переговорными пространствами организации. Система позволяет сотрудникам находить свободные комнаты, создавать и управлять бронированиями, отслеживать занятость помещений и анализировать эффективность использования ресурсов.

Проект разработан на Django с использованием PostgreSQL. Особое внимание уделено целостности данных, предотвращению конфликтов расписания, разграничению доступа и обработке конкурентных запросов.

<p align="center">
  <img src="docs/screenshot-main.png" alt="Главная страница CORE" width="800">
</p>

---

## Что делает проект интересным

Бронирование переговорок кажется простой задачей — ровно до момента, когда два сотрудника одновременно жмут «Забронировать» на один и тот же слот. **CORE решает именно эту проблему на двух уровнях:**

- **Двухуровневая защита от гонок** — проверка в `Booking.clean()` + `ExclusionConstraint` в PostgreSQL (`tstzrange && tstzrange`). Даже если Python-валидация пропустила конфликт, БД его не пропустит.
- **Единственный источник правды** — все бизнес-правила живут в `Booking.clean()`. Сервисный слой не дублирует проверки, что исключает их расхождение между web, API и management-командами.
- **CQRS-lite** — `selectors/` для чтения, `services/` для записи. Бизнес-логика не размазана по HTTP-обработчикам.
- **Портируемые отчёты** — агрегация в Python (клиппинг по границам периода), а не `Sum(interval)` — работает и на SQLite, и на PostgreSQL без изменения кода.

---

## Возможности

### Управление переговорными комнатами

- Каталог комнат с фото, вместимостью, расположением, оборудованием.
- Поиск и фильтрация по вместимости и оборудованию.
- Проверка доступности на выбранную дату и временной интервал.

### Управление бронированиями

- Создание, редактирование (включая перенос в другую комнату), отмена (soft delete).
- Автоматическая проверка бизнес-правил.
- Двухуровневая защита от конфликтов расписания.
- Email-подтверждение после создания брони.
- Идемпотентные напоминания за 15 минут до встречи.

### Календарь занятости

- Расписание по месяцам с навигацией.
- Разграничение видимости: обычный пользователь видит только свои брони, staff — все.
- Маскировка названий чужих встреч («Занято») — как в Outlook/Google Calendar.

### Отчётность и аналитика

- Статистика использования комнат за месяц.
- Экспорт в CSV (`utf-8-sig`, `;`) — совместимость с русским Excel.

### Дополнительно

- Авторизация и регистрация, ролевая модель.
- REST API + JWT-аутентификация.
- Rate limiting (`/api/token/` — 5/мин).
- OpenAPI-схема + Swagger UI (`/api/docs/`).
- Health-check `/healthz/` для Docker.
- Интеграция с Google Calendar (ссылка на предзаполненное событие).
- Приватность чужих встреч.
- Админ-панель Django.

---

## Интерфейс

| Главная страница | Создание бронирования |
|:---:|:---:|
| <img src="docs/screenshot-main.png" width="400" alt="Главная"> | <img src="docs/screenshot-form.png" width="400" alt="Форма"> |
| *Каталог переговорных комнат* | *Создание и редактирование брони* |

| Календарь занятости | Отчётность |
|:---:|:---:|
| <img src="docs/screenshot-calendar.png" width="400" alt="Календарь"> | <img src="docs/screenshot-report.png" width="400" alt="Отчёт"> |
| *Расписание бронирований* | *Статистика использования помещений* |

---

## Бизнес-правила бронирования

| Правило | Описание |
|---|---|
| Отсутствие пересечений | Одна комната — максимум одно активное бронирование на интервал |
| Ограничение длительности | Не более 4 часов |
| Проверка времени | Нельзя бронировать в прошлом |
| Временные границы | Бронирование не может пересекать полночь |
| Лимит пользователя | Не более трёх броней в день (по локальной дате `Europe/Moscow`) |
| Одновременные встречи | Пользователь не может быть в двух комнатах одновременно |
| Редактирование | Сама редактируемая бронь исключается из проверки |
| Отмена | Отменённые брони не блокируют интервалы |

### Защита от пересечений

**Уровень приложения.** Все правила — в `Booking.clean()`. Он вызывается автоматически из:

- `ModelForm.is_valid()` (web);
- `BookingSerializer.validate()` (API);
- `Booking.save()` → `full_clean()` (сервис, management-команды).

Сервисный слой **не дублирует** проверки — только транзакции и блокировки:

```python
@transaction.atomic
def create_booking(user, room, start_time, end_time, title=None):
    Room.objects.select_for_update().get(pk=room.pk)   # сериализация
    return Booking.objects.create(...)                 # save() → clean()
```

`select_for_update()` блокирует строку комнаты: второй параллельный запрос ждёт коммита первого. Один механизм для web и API — нет расхождений в поведении.

**Уровень базы данных.** `ExclusionConstraint` в PostgreSQL:

```sql
ALTER TABLE bookings_booking
ADD CONSTRAINT no_overlapping_bookings
EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(start_time, end_time) WITH &&
) WHERE (status = 'active');
```

Требует расширения `btree_gist` — создаётся init-скриптом `docker/postgres-init/01-extensions.sql`.

> **SQLite vs PostgreSQL.** На SQLite `ExclusionConstraint` физически не создаётся. Тесты `test_exclusion.py` автоматически пропускаются, если `connection.vendor != 'postgresql'`. Для полного прогона — используйте PostgreSQL (см. раздел «Тестирование»).

### Отмена бронирований

Soft delete: статус меняется на `cancelled`, запись остаётся. Позволяет сохранять историю, исключать отменённые встречи из аналитики и освобождать интервалы. **Идемпотентна** — повторный вызов `cancel` возвращает тот же результат.

---

## Технологический стек

| Компонент | Технологии |
|---|---|
| Язык | Python 3.12 |
| Backend | Django 6.1 |
| REST API | Django REST Framework 3.18 |
| API-аутентификация | SimpleJWT 5.3 |
| OpenAPI | drf-spectacular |
| БД | PostgreSQL 16 |
| ORM | Django ORM |
| HTML | Django Templates |
| Стили / интерактив | CSS, JavaScript |
| Раздача статики | WhiteNoise + Nginx |
| Reverse proxy | Nginx 1.27 |
| WSGI | Gunicorn 23 |
| Контейнеризация | Docker, Docker Compose |
| Тестирование | Django TestCase |
| Контроль версий | Git |

---

## Архитектура

Проект организован по принципу разделения ответственности.

```text
booking_service/
│
├── bookings/
│   │
│   ├── api/                        # REST API
│   │   ├── serializers.py
│   │   ├── throttles.py            # LoginRateThrottle
│   │   ├── views.py
│   │   └── urls.py
│   │
│   ├── fixtures/
│   │   └── rooms.json              # демо-данные комнат
│   │
│   ├── management/
│   │   └── commands/
│   │       └── send_reminders.py   # напоминания за 15 минут
│   │
│   ├── selectors/                  # Чтение
│   │   ├── booking_selectors.py
│   │   ├── report_selectors.py
│   │   └── room_selectors.py
│   │
│   ├── services/                   # Запись + транзакции
│   │   ├── availability_service.py
│   │   └── booking_service.py
│   │
│   ├── views/                      # HTTP-обработчики
│   │   ├── auth_views.py
│   │   ├── booking_views.py
│   │   ├── calendar_views.py
│   │   ├── health_views.py
│   │   ├── report_views.py
│   │   ├── room_views.py
│   │   └── utils.py
│   │
│   ├── tests/                      # 80 тестов
│   │   ├── test_api.py
│   │   ├── test_api_drf.py
│   │   ├── test_calendar.py
│   │   ├── test_exclusion.py
│   │   ├── test_models.py
│   │   ├── test_notifications.py
│   │   ├── test_reports.py
│   │   └── test_views.py
│   │
│   ├── static/bookings/            # CSS, JS
│   ├── templates/bookings/         # Django-шаблоны
│   │
│   ├── migrations/                 # 0001–0008
│   │
│   ├── admin.py
│   ├── apps.py
│   ├── forms.py
│   ├── models.py
│   ├── signals.py
│   └── urls.py
│
├── config/                         # Django-проект
│   ├── settings.py
│   ├── urls.py
│   ├── asgi.py
│   └── wsgi.py
│
├── docker/
│   └── postgres-init/              # init-скрипты Postgres
│       ├── 01-extensions.sql       # CREATE EXTENSION btree_gist
│       └── 02-app-user.sql         # непривилегированный user
│
├── docs/
│   ├── screenshot-calendar.png
│   ├── screenshot-form.png
│   ├── screenshot-main.png
│   └── screenshot-report.png
│
├── .dockerignore
├── .env.example
├── .env.postgres.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml              # production-like: nginx + web + db
├── entrypoint.sh
├── nginx.conf
├── manage.py
├── requirements.txt
└── README.md
```

### Ключевые принципы

- **CQRS-lite.** `selectors/` — только чтение, `services/` — только запись. Бизнес-логика не в HTTP-обработчиках.
- **Единственный источник правды.** Все проверки — в `Booking.clean()`.
- **Транзакционность.** `@transaction.atomic` + `select_for_update()` на строке комнаты.
- **События после коммита.** Email через `transaction.on_commit()` — письмо не уйдёт о брони, которая откатилась.

---

## Ключевые технические решения

### 1. PostgreSQL Exclusion Constraint

Защита от гонок на уровне БД. Работает даже если оба запроса прошли Python-валидацию. Проверка в приложении даёт понятную обратную связь пользователю, ограничение БД — окончательную гарантию.

### 2. Единый механизм блокировки

`select_for_update()` в сервисе, а не в API-view. Web- и API-пути используют один код — нет расхождений в поведении.

### 3. Транзакционные уведомления

Email отправляется только после `transaction.on_commit`. Ошибка отправки логируется, но не роняет создание брони.

### 4. Идемпотентные напоминания

Поле `Booking.reminder_sent_at` фиксирует факт отправки. При запуске `send_reminders` раз в 15 минут дублей не будет. При ошибке — поле не проставляется, попытка повторится.

### 5. Портируемые отчёты

Агрегация в Python с клиппингом по границам периода. SQLite не поддерживает `Sum(interval)` — Python-цикл даёт одинаковый результат на обеих БД. Бронь через границу месяца не завышает `total_hours` в обоих месяцах.

---

## Быстрый старт

```bash
git clone https://github.com/Lapina-Polina/booking_service.git && cd booking_service
cp .env.example .env
docker compose up -d --build
docker compose exec web python manage.py createsuperuser
docker compose exec web python manage.py loaddata rooms.json
```

Приложение: **http://localhost/** · Админка: **http://localhost/admin/** · API: **http://localhost/api/** · Swagger: **http://localhost/api/docs/**

---

## Установка и запуск

### Требования

- Git
- Docker
- Docker Compose v2

Устанавливать Python, Django и PostgreSQL на хост не требуется.

### 1. Клонирование и настройка

```bash
git clone https://github.com/Lapina-Polina/booking_service.git
cd booking_service
cp .env.example .env
```

Файл `.env` в репозиторий не коммитится (см. `.gitignore`). В репозитории только `.env.example`.

> ⚠️ **SQLite vs PostgreSQL.** Если в `.env` не задан `POSTGRES_HOST`, приложение использует SQLite (`db.sqlite3`). Это удобно для быстрого dev-цикла, но:
> - `ExclusionConstraint` на SQLite **не создаётся**;
> - `test_exclusion.py` **пропускается**;
> - поведение не совпадает с production.
>
> Для полноценной проверки на PostgreSQL — используйте `.env.postgres.example`.

### 2. Запуск через Docker

```bash
docker compose up -d --build
docker compose ps
```

Ожидаемое состояние: `db` — healthy, `web` — healthy, `nginx` — running.

### 3. Создание администратора

```bash
docker compose exec web python manage.py createsuperuser
```

### 4. Демонстрационные комнаты (опционально)

```bash
docker compose exec web python manage.py loaddata rooms.json
```

> Фикстура содержит комнаты с фиксированными PK (1–5). Повторная загрузка заменит существующие записи. Рекомендуется только на чистой БД.

### 5. Доступ

| Ресурс | Адрес |
|---|---|
| Веб-приложение | http://localhost/ |
| Админ-панель | http://localhost/admin/ |
| REST API | http://localhost/api/ |
| Swagger UI | http://localhost/api/docs/ |
| OpenAPI-схема | http://localhost/api/schema/ |
| Health-check | http://localhost/healthz/ |

### 6. Запуск на PostgreSQL с хоста

Если хотите запускать Django на хосте (для отладки в IDE):

```bash
cp .env.postgres.example .env
docker compose up -d db
python manage.py migrate
python manage.py runserver
```

### Production-режим

`docker-compose.yml` собирает образ с кодом внутри (без bind-mount). Изменения в коде требуют пересборки: `docker compose up -d --build`. Для hot-reload в dev — добавьте свой `docker-compose.override.yml` с монтированием `.:/app`.

---

## Настройка окружения

| Переменная | Назначение | Пример |
|---|---|---|
| `DJANGO_SECRET_KEY` | Секретный ключ Django | Сгенерированное значение |
| `DJANGO_DEBUG` | Режим отладки | `1` / `0` |
| `DJANGO_ALLOWED_HOSTS` | Разрешённые хосты | `localhost,127.0.0.1` |
| `DJANGO_USE_HTTPS` | HTTPS-редиректы и secure cookies | `0` / `1` |
| `DJANGO_HSTS_SECONDS` | HSTS TTL (0 = выключен) | `0` |
| `POSTGRES_HOST` | Хост БД (пусто = SQLite) | `db` / `localhost` |
| `POSTGRES_PORT` | Порт БД | `5432` / `5433` |
| `POSTGRES_DB` | Имя БД | `booking` |
| `POSTGRES_USER` | Пользователь БД | `booking` |
| `POSTGRES_PASSWORD` | Пароль БД | Локальный пароль |
| `EMAIL_BACKEND` | Бэкенд почты | `console` / `smtp.EmailBackend` |
| `DEFAULT_FROM_EMAIL` | Адрес отправителя | `CORE <noreply@core.local>` |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS` | SMTP | — |

### Настройка для production

1. Сгенерировать `DJANGO_SECRET_KEY`:
   ```bash
   python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
   ```
2. Установить `DJANGO_DEBUG=0`.
3. Настроить `DJANGO_ALLOWED_HOSTS` для домена.
4. Заменить дефолтные пароли PostgreSQL (в `.env` и `docker/postgres-init/02-app-user.sql`).
5. Настроить SMTP.
6. Настроить TLS-терминатор (nginx / Cloudflare / ALB) и установить `DJANGO_USE_HTTPS=1`.
7. После стабилизации HTTPS — включить HSTS: `DJANGO_HSTS_SECONDS=31536000`.

> ⚠️ При `DJANGO_USE_HTTPS=1` без TLS-терминатора возникнет бесконечный редирект 301 http→https. Для локального docker-compose — `DJANGO_USE_HTTPS=0`.

---

## REST API

Префикс — `/api/`.

| Метод | Endpoint | Назначение | Права |
|---|---|---|---|
| `GET` | `/api/rooms/` | Список комнат | Аноним |
| `GET` | `/api/bookings/` | Список броней | Авторизованный |
| `POST` | `/api/bookings/` | Создать бронь | Авторизованный |
| `PATCH` | `/api/bookings/<id>/` | Изменить | Владелец / staff |
| `DELETE` | `/api/bookings/<id>/` | Отменить (soft) | Владелец / staff |
| `POST` | `/api/bookings/<id>/cancel/` | Отменить (идемпотентно) | Владелец / staff |
| `POST` | `/api/token/` | JWT | Rate limit 5/мин |
| `POST` | `/api/token/refresh/` | Обновить access | — |
| `GET` | `/api/schema/` | OpenAPI-схема | Публичный |
| `GET` | `/api/docs/` | Swagger UI | Публичный |
| `GET` | `/healthz/` | Health-check | Публичный |

### Пример: получить JWT

```bash
curl -X POST http://localhost/api/token/ \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "admin"}'
```

### Пример: авторизованный запрос

```bash
curl http://localhost/api/bookings/ \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

### Ошибки бизнес-логики

Нарушение правил → `400` с описанием по полям:

```json
{
  "start_time": ["Нельзя бронировать на прошедшее время."]
}
```

Конкурентный конфликт (слот заняли между проверкой и INSERT) → `400` с общей ошибкой — финально ловится `ExclusionConstraint`.

---

## Тестирование

Проект содержит **80 тестовых методов** в `bookings/tests/`. Покрытие:

| Область | Что проверяется |
|---|---|
| Модели | Создание, ограничения, лимиты, пересечения |
| Бизнес-логика | Правила создания / изменения / отмены |
| PostgreSQL | `ExclusionConstraint` (skip на SQLite) |
| Views | Все основные пользовательские сценарии |
| REST API | CRUD, права, JWT, ошибки |
| Аутентификация | Доступ авторизованных / анонимов |
| Сигналы | Отправка email после коммита |
| Календарь | Сетка, навигация, видимость |
| Отчётность | Статистика, CSV, границы периода |
| Приватность | Маскировка чужих названий |
| Rate limiting | Throttling `/api/token/` |
| Health-check | `/healthz/` |

### Запуск локально

На PostgreSQL (обязательно для `ExclusionConstraint`):

```bash
docker compose run --rm web python manage.py test bookings.tests -v 2
```

Ожидаемый результат:

```text
Ran 80 tests
OK
```

На SQLite (без `POSTGRES_HOST`):

```bash
python manage.py test bookings.tests
```

Ожидаемый результат:

```text
Ran 80 tests
OK (skipped=2)
```

Два пропущенных теста — `bookings/tests/test_exclusion.py` (требуют PostgreSQL).

---

## Безопасность

- Сессионная аутентификация (web) + JWT (API, access — 1 ч, refresh — 7 дней).
- CSRF-защита для форм.
- Чужой объект → `404`, а не `403` — чтобы не раскрывать существование.
- Валидация на уровне модели (`Booking.clean()`).
- Целостность расписания на уровне PostgreSQL.
- Хранение паролей стандартными средствами Django.
- **Rate limiting:** `login` — 5/мин/IP (защита от брутфорса), `anon` — 30/мин, `user` — 120/мин.
- **Минимальные привилегии в БД:** приложение под `booking`, а не под `postgres`.
- **Секреты через env:** `.env` не коммитится, `.env.example` проверяется на плейсхолдеры (`PLACEHOLDER_SECRETS`).
- **HTTPS-режим** через `DJANGO_USE_HTTPS` (secure cookies, HSTS, SSL-редирект).
- **Приватность:** чужие названия встреч → «Занято».

---

## Известные ограничения

- Консольный email-бэкенд в dev. Для реальной отправки — SMTP через `.env`.
- Напоминания требуют внешнего планировщика (cron / systemd timer).
- Google Calendar — только предзаполнение события, двусторонней синхронизации нет.
- PostgreSQL-специфичные механизмы (`ExclusionConstraint`, `btree_gist`) не проверяются на SQLite — для полного прогона тестов используйте PostgreSQL.
- `ExclusionConstraint` создаётся миграцией с `RunSQL` — при пересоздании БД без init-скрипта миграция упадёт (см. Troubleshooting).
- Отчётная агрегация в Python. При росте данных до десятков тысяч строк — стоит `iterator(chunk_size=...)` или `Sum(interval)` с флагом «PostgreSQL-only».

---

## Troubleshooting

### `docker compose up` падает на `migrate` с `operator class "gist_...range_ops" does not exist`

Не установлено `btree_gist`. Volume `pgdata` создан до появления init-скрипта.

```bash
docker compose down -v      # удалит данные
docker compose up -d --build
```

Или вручную:

```bash
docker compose exec db psql -U postgres -d booking -c "CREATE EXTENSION IF NOT EXISTS btree_gist;"
```

### `password authentication failed for user "booking"`

Init-скрипт `02-app-user.sql` не выполнился. Как выше — `docker compose down -v`. Проверить:

```bash
docker compose exec db psql -U postgres -c "\du"
```

### `permission denied to create database` при `manage.py test`

У роли `booking` нет атрибута `CREATEDB` — Django не может создать временную БД `test_booking`. Дать:

```bash
docker compose exec db psql -U postgres -c "ALTER ROLE booking CREATEDB;"
```

Или добавить `CREATEDB` в `docker/postgres-init/02-app-user.sql` — тогда при чистой сборке (`down -v && up`) всё поднимется без ручного шага.

### Вечный редирект http → https

`DJANGO_USE_HTTPS=1`, но TLS-терминатор не настроен. Для локального Docker:

```bash
# в .env
DJANGO_USE_HTTPS=0
```

```bash
docker compose restart web
```

### Изменения в коде не подхватываются

`docker-compose.yml` собирает образ с кодом внутри. Пересоберите: `docker compose up -d --build`. Для hot-reload добавьте свой `docker-compose.override.yml` с `volumes: ["./:/app"]`.

### `ExclusionConstraint` не срабатывает в тестах

Тесты на SQLite (нет `POSTGRES_HOST`). Установите `POSTGRES_HOST` и запускайте через `docker compose run --rm web ...`.

### Swagger не открывается

Проверьте: `curl http://localhost/api/schema/`. `drf-spectacular` должен быть в `INSTALLED_APPS`, `DEFAULT_SCHEMA_CLASS` — в `REST_FRAMEWORK`.

### Файлы из `/media/` не отдаются

Production (`DEBUG=0`): fallback на Django выключен — убедитесь, что `collectstatic` и загрузки идут в volume, смонтированный в nginx.

```bash
docker compose exec web ls -la /app/media/rooms/
```

---

## Contributing

PR приветствуются. Перед отправкой:

1. Убедитесь, что `docker compose run --rm web python manage.py test bookings.tests` — зелёный.
2. Миграции проверены: `python manage.py makemigrations --check --dry-run`.
3. Добавлены тесты на новое поведение (если применимо).
4. Соблюдается стиль существующих файлов (docstrings в верхней части модуля, разделители секций `# ====`).

---

## License

MIT License.

---

## Авторство

**CORE — учебный проект в рамках VK Education Projects.**

Проект демонстрирует практическое применение принципов проектирования информационных систем, разработки серверных приложений, моделирования данных, построения REST API, транзакционной обработки операций и тестирования программного обеспечения.

**Основной акцент:** надёжность бизнес-логики и целостность данных при конкурентных бронированиях.