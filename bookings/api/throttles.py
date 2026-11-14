from rest_framework.throttling import AnonRateThrottle


class LoginRateThrottle(AnonRateThrottle):
    """Строгий лимит на /api/token/ — защита от брутфорса пароля."""
    scope = "login"