# Troubleshooting

Развёрнутые ответы на типовые проблемы. Краткая диагностика — в основном [README](../README.md).

---

## `operator class "gist_...range_ops" does not exist` при `migrate`

Не установлено расширение `btree_gist`. Обычно причина — volume `pgdata` создан раньше, чем появился init-скрипт, поэтому `docker/postgres-init/01-extensions.sql` не выполнился.

```bash
docker compose down -v      # удалит данные
docker compose up -d --build
```

Либо вручную на существующей базе:

```bash
docker compose exec db psql -U postgres -d booking -c "CREATE EXTENSION IF NOT EXISTS btree_gist;"
docker compose exec web python manage.py migrate
```

## `password authentication failed for user "booking"`

Init-скрипт `docker/postgres-init/02-app-user.sql` не выполнился — роль не создана или пароль в `.env` не совпадает с тем, что был при первой инициализации.

```bash
docker compose exec db psql -U postgres -c "\du"
```

Если роли нет или пароль расходится — пересоздать volume (`down -v && up -d --build`). Пароль меняется только при инициализации: PostgreSQL не применяет новые значения из env к уже существующей базе.

## `permission denied to create database` при `manage.py test`

Django создаёт временную базу `test_booking`, для этого роли нужен атрибут `CREATEDB`.

```bash
docker compose exec db psql -U postgres -c "ALTER ROLE booking CREATEDB;"
```

Чтобы это работало сразу при чистой сборке, добавьте `CREATEDB` в `docker/postgres-init/02-app-user.sql`. Альтернатива без расширения прав — флаг `--keepdb`.

## Вечный редирект http → https

Включён `DJANGO_USE_HTTPS=1`, но TLS-терминатора нет. Для локального Docker:

```bash
# в .env
DJANGO_USE_HTTPS=0
docker compose restart web
```

В production редирект должен завершаться на прокси (nginx, Cloudflare, ALB), а приложение получает уже HTTPS-запрос.

## Изменения в коде не подхватываются

`docker-compose.yml` собирает образ с кодом внутри (без bind-mount) — это осознанно, чтобы dev и production вели себя одинаково.

```bash
docker compose up -d --build
```

Для hot-reload создайте локальный `docker-compose.override.yml`:

```yaml
services:
  web:
    volumes:
      - ./:/app
```

Либо запускайте точечно с монтированием:

```bash
docker compose run --rm -v "$PWD":/app web python manage.py test bookings.tests
```

## `ExclusionConstraint` не срабатывает в тестах

Тесты идут на SQLite — значит `POSTGRES_HOST` не задан. Тесты на constraint пропускаются автоматически.

```bash
docker compose run --rm web python manage.py test bookings.tests
```

Если нужен именно SQLite (быстрый прогон остальных тестов) — один пропуск это нормальное поведение, в выводе будет `skipped`.

## Не открывается Swagger

```bash
curl http://localhost/api/schema/
```

Если ответ не JSON — проверьте, что `drf_spectacular` есть в `INSTALLED_APPS`, а `DEFAULT_SCHEMA_CLASS` указан в `REST_FRAMEWORK`. Неверный путь к статике UI обычно означает, что не выполнен `collectstatic`.

## Файлы из `/media/` не отдаются

При `DEBUG=0` Django не раздаёт медиа — это должен делать nginx из смонтированного volume.

```bash
docker compose exec web ls -la /app/media/rooms/
docker compose exec nginx ls -la /media/rooms/
```

Если внутри контейнера файлы есть, а снаружи нет — проверьте `location /media/` в `nginx.conf` и совпадение путей в `docker-compose.yml`.

## Предупреждения `RemovedInDjango2028Warning` про `EMAIL_*`

В Django 6.x настройки почты переезжают в `MAILERS`. На текущей версии `EMAIL_*` работают; предупреждения не влияют на функциональность и не являются ошибкой. Миграция на `MAILERS` — за рамками проекта.

## Устаревший `python` на macOS

В системном Python на macOS нет алиаса `python`, только `python3`. Для локального запуска:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py runserver
```

Если проект запускается через Docker, установка Python на хост не требуется.