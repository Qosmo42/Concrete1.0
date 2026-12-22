from django.db import models


class CalculationHistory(models.Model):
    task = models.CharField(
        max_length=200,
        verbose_name='Название задачи'
    )

    input_data = models.JSONField(
        verbose_name='Введённые данные'
    )

    result = models.JSONField(
        verbose_name='Результат'
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name='Дата и время'
    )

    def __str__(self):
        return f'{self.task} — {self.created_at:%d.%m.%Y %H:%M}'

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Запись истории'
        verbose_name_plural = 'История вычислений'