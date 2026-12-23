from django.contrib.auth.base_user import BaseUserManager


class UserManager(BaseUserManager):
    """Manager that uses the email as the user identifier."""

    def _create_user(self, email, password, **extra_fields):
        if not email:
            raise ValueError('O email é obrigatório.')
        user = self.model(email=self.normalize_email(email), **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', False)
        extra_fields.setdefault('is_superuser', False)
        return self._create_user(email, password, **extra_fields)

    create_user.alters_data = True

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)

        if extra_fields['is_staff'] is not True:
            raise ValueError('O superusuário deve ter is_staff=True.')
        if extra_fields['is_superuser'] is not True:
            raise ValueError('O superusuário deve ter is_superuser=True.')

        return self._create_user(email, password, **extra_fields)

    create_superuser.alters_data = True
