"""
Django settings for config project.

Файл настроек проекта CORE.
Разделен на логические блоки: безопасность, приложения, база данных, статика,
API и настройки почты. Готов к работе как в режиме разработки, так и в Production.
"""

import warnings
from django.core.exceptions import ImproperlyConfigured
import os
from pathlib import Path
from datetime import timedelta

from dotenv import load_dotenv

# ===========================================================================
# 1. ПУТИ И ЗАГРУЗКА ОКРУЖЕНИЯ
# ===========================================================================
BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / '.env')


def env_bool(name: str, default: str = '0') -> bool:
    """Читает булеву переменную окружения: 1/true/yes/on = True."""
    return os.getenv(name, default).strip().lower() in ('1', 'true', 'yes', 'on')


# ===========================================================================
# 2. БЕЗОПАСНОСТЬ (Security)
# ===========================================================================
DEBUG = env_bool('DJANGO_DEBUG')

SECRET_KEY = os.getenv('DJANGO_SECRET_KEY')

PLACEHOLDER_SECRETS = {
    'dev-only-insecure-change-me',
    'dev-insecure-change-me',
    'CHANGE_ME',
    'change-me-in-production',
}

if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = 'dev-only-insecure-change-me'
    else:
        raise RuntimeError(
            'DJANGO_SECRET_KEY не задан. Для production он обязателен. '
            'Создай .env на основе .env.example.'
        )

if not DEBUG and SECRET_KEY in PLACEHOLDER_SECRETS:
    raise RuntimeError(
        'DJANGO_SECRET_KEY содержит плейсхолдер из .env.example. '
        'Для production сгенерируй настоящий ключ: '
        'python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"'
    )

ALLOWED_HOSTS = [
    h.strip()
    for h in os.getenv('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1,0.0.0.0').split(',')
    if h.strip()
]

# HTTPS-режим
USE_HTTPS = env_bool('DJANGO_USE_HTTPS')

if not DEBUG and len(SECRET_KEY) < 50:
    warnings.warn('DJANGO_SECRET_KEY короче 50 символов — сгенерируй новый.', RuntimeWarning)

# ===========================================================================
# 3. БАЗОВАЯ ЗАЩИТА (Включается ВСЕГДА, даже без HTTPS)
# ===========================================================================
# Запрет на встраивание сайта в <iframe> (защита от кликджекинга)
X_FRAME_OPTIONS = 'DENY'

# Запрет браузеру "угадывать" MIME-тип файла (защита от XSS через подмену картинок на JS)
SECURE_CONTENT_TYPE_NOSNIFF = True

# Политика Referer: не сливаем URL пользователей на сторонние сайты
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'

# Защита от атак через window.opener (устаревшие браузеры)
SECURE_CROSS_ORIGIN_OPENER_POLICY = 'same-origin'

# HttpOnly cookies (JS не может украсть сессию через XSS)
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = False  # Оставляем False, чтобы JS мог брать csrfToken из cookie
SESSION_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_SAMESITE = 'Lax'

# ===========================================================================
# 4. ПРИЛОЖЕНИЯ И MIDDLEWARE
# ===========================================================================
INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # Сторонние библиотеки
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',  # отзыв refresh-токенов
    'drf_spectacular',

    # Локальные приложения
    'bookings',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

# ===========================================================================
# 5. ШАБЛОНЫ (Templates)
# ===========================================================================
TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'
ASGI_APPLICATION = 'config.asgi.application'

# ===========================================================================
# 6. БАЗА ДАННЫХ (Database)
# ===========================================================================
if os.getenv('POSTGRES_HOST'):
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': os.getenv('POSTGRES_DB', 'booking'),
            'USER': os.getenv('POSTGRES_USER', 'booking'),
            'PASSWORD': os.getenv('POSTGRES_PASSWORD', 'booking'),
            'HOST': os.getenv('POSTGRES_HOST', 'localhost'),
            'PORT': os.getenv('POSTGRES_PORT', '5432'),
            'CONN_MAX_AGE': 60,
            # Проверяет, живо ли соединение из пула, прежде чем его отдать
            'CONN_HEALTH_CHECKS': True,
            'OPTIONS': {'connect_timeout': 10},
        }
    }
else:
    if not DEBUG:
        raise ImproperlyConfigured(
            'POSTGRES_HOST не задан: без PostgreSQL не работает защита '
            'от пересечений броней (ExclusionConstraint, миграция 0005).'
        )
    warnings.warn(
        'SQLite: ExclusionConstraint отключён, конкурентная защита отсутствует.',
        RuntimeWarning,
    )
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
        }
    }

# ===========================================================================
# 7. АУТЕНТИФИКАЦИЯ И ПАРОЛИ
# ===========================================================================
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

# В CI и тестах стойкость хеша не проверяется — экономим минуты прогона.
# Включается только переменной окружения, в production не влияет.
if env_bool('DJANGO_TEST_FAST_HASH') or os.getenv('GITHUB_ACTIONS'):
    PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']

# ===========================================================================
# 8. ИНТЕРНАЦИОНАЛИЗАЦИЯ
# ===========================================================================
LANGUAGE_CODE = 'ru-ru'
TIME_ZONE = 'Europe/Moscow'
USE_I18N = True
USE_TZ = True

# ===========================================================================
# 9. СТАТИКА И МЕДИАФАЙЛЫ
# ===========================================================================
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": (
            "django.contrib.staticfiles.storage.StaticFilesStorage"
            if DEBUG else
            "whitenoise.storage.CompressedManifestStaticFilesStorage"
        ),
    },
}

WHITENOISE_MAX_AGE = 31536000
DATA_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

LOGIN_URL = 'login'
LOGIN_REDIRECT_URL = 'room_list'
LOGOUT_REDIRECT_URL = 'room_list'

# ===========================================================================
# 10. HTTPS-НАСТРОЙКИ (только при DJANGO_USE_HTTPS=1)
# ===========================================================================
if USE_HTTPS:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    CSRF_TRUSTED_ORIGINS = [
        f'https://{h}' for h in ALLOWED_HOSTS
        if h not in ('localhost', '127.0.0.1', '0.0.0.0') and h != '*'
    ]
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_SSL_REDIRECT = True

    SECURE_HSTS_SECONDS = int(os.getenv('DJANGO_HSTS_SECONDS', '0'))
    # include_subdomains/preload имеют смысл только при включённом HSTS
    SECURE_HSTS_INCLUDE_SUBDOMAINS = SECURE_HSTS_SECONDS > 0
    SECURE_HSTS_PRELOAD = SECURE_HSTS_SECONDS > 0
else:
    CSRF_TRUSTED_ORIGINS = [
        'http://localhost:8000',
        'http://127.0.0.1:8000',
        'http://localhost',
        'http://127.0.0.1',
    ]

# ===========================================================================
# 11. КЭШИРОВАНИЕ
# ===========================================================================
# FileBasedCache: общий для всех воркеров gunicorn.
# LocMemCache не подходит — счётчики троттлинга жили бы в каждом
# процессе отдельно, и лимит умножался бы на число воркеров.
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.filebased.FileBasedCache',
        'LOCATION': '/tmp/core-cache',
    }
}

# ===========================================================================
# 12. ЛОГИРОВАНИЕ
# ===========================================================================
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'verbose': {
            'format': '[{asctime}] {levelname} {name}: {message}',
            'style': '{',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'verbose',
        },
    },
    'root': {
        'handlers': ['console'],
        'level': 'INFO',
    },
    'loggers': {
        'django.request': {
            'handlers': ['console'],
            'level': 'ERROR',
            'propagate': False,
        },
        # Попытки подбора пароля, подозрительные запросы — видно на демо
        'django.security': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
        'bookings': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
    },
}

# ===========================================================================
# 13. REST FRAMEWORK, JWT И OPENAPI
# ===========================================================================
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'rest_framework_simplejwt.authentication.JWTAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ),
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticatedOrReadOnly',
    ],
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 20,
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': '30/min',
        'user': '120/min',
        'login': '5/min',
    },
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',
}

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(hours=1),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
    # Каждый refresh выдаёт новую пару, старый уходит в blacklist
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'UPDATE_LAST_LOGIN': True,
}

SPECTACULAR_SETTINGS = {
    'TITLE': 'CORE API',
    'DESCRIPTION': 'Сервис бронирования переговорных комнат',
    'VERSION': '1.0.0',
    'SERVE_INCLUDE_SCHEMA': False,
    'COMPONENT_SPLIT_REQUEST': True,
}

# ===========================================================================
# 14. НАСТРОЙКИ ПОЧТЫ (Email)
# ===========================================================================
EMAIL_BACKEND = os.getenv(
    'EMAIL_BACKEND',
    'django.core.mail.backends.console.EmailBackend',
)
EMAIL_HOST = os.getenv('EMAIL_HOST', 'localhost')
EMAIL_PORT = int(os.getenv('EMAIL_PORT') or '25')
EMAIL_HOST_USER = os.getenv('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = os.getenv('EMAIL_HOST_PASSWORD', '')
EMAIL_USE_TLS = env_bool('EMAIL_USE_TLS')      # порт 587
EMAIL_USE_SSL = env_bool('EMAIL_USE_SSL')      # порт 465 (TLS и SSL несовместимы)
EMAIL_TIMEOUT = int(os.getenv('EMAIL_TIMEOUT', '10'))
DEFAULT_FROM_EMAIL = os.getenv('DEFAULT_FROM_EMAIL', 'CORE <noreply@core.local>')
SERVER_EMAIL = DEFAULT_FROM_EMAIL               # от кого уходят письма об ошибках 500
EMAIL_SUBJECT_PREFIX = '[CORE] '

# ===========================================================================
# 15. БИЗНЕС-ПРАВИЛА БРОНИРОВАНИЯ
# ===========================================================================
MAX_BOOKING_HOURS = int(os.getenv('MAX_BOOKING_HOURS', '4'))
MAX_BOOKINGS_PER_DAY = int(os.getenv('MAX_BOOKINGS_PER_DAY', '3'))

# ===========================================================================
# 16. АДМИНИСТРАТОРЫ
# ===========================================================================
ADMINS = [('CORE Admin', os.getenv('ADMIN_EMAIL', 'admin@core.local'))]