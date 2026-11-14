# utils/tokens.py
from django.contrib.auth.tokens import PasswordResetTokenGenerator

class EmailVerificationTokenGenerator(PasswordResetTokenGenerator):
    def _make_hash_value(self, user, timestamp):
        # Включаем is_active: как только юзер активируется, токен станет недействительным
        return f"{user.pk}{user.password}{timestamp}{user.is_active}"

email_verification_token = EmailVerificationTokenGenerator()