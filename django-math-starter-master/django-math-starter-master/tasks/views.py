import math
import statistics

from django.shortcuts import render, redirect
from .models import CalculationHistory


TASKS = {
    'algebra': {
        'title': 'Квадратные уравнения',
        'description': 'Решение квадратных уравнений вида ax² + bx + c = 0.',
    },
    'graphs': {
        'title': 'Графики функций',
        'description': 'Построение графика квадратичной функции.',
    },
    'statistics': {
        'title': 'Статистика',
        'description': 'Вычисление основных статистических показателей.',
    },
    'matrices': {
        'title': 'Матричные вычисления',
        'description': 'Сложение, вычитание и умножение матриц 2×2.',
    },
}


def number(request, name):
    value = request.POST.get(name, '').strip().replace(',', '.')

    if not value:
        raise ValueError('Заполните все поля.')

    return float(value)


def fmt(value):
    if isinstance(value, complex):
        return f'{value.real:.2f} {"+" if value.imag >= 0 else "-"} {abs(value.imag):.2f}i'

    if isinstance(value, float):
        if math.isclose(value, round(value), abs_tol=1e-10):
            return str(round(value))
        return f'{value:.2f}'

    return str(value)


def make_result(rows):
    return [
        {'label': label, 'value': fmt(value)}
        for label, value in rows
    ]


def home(request):
    tasks = [
        {'slug': slug, **task}
        for slug, task in TASKS.items()
    ]

    return render(request, 'tasks/list.html', {
        'tasks': tasks
    })


def save_calculation(request, task, result):
    input_data = {
        key: value
        for key, value in request.POST.items()
        if key != 'csrfmiddlewaretoken'
    }

    CalculationHistory.objects.create(
        task=task['title'],
        input_data=input_data,
        result=result
    )


def task_detail(request, slug):
    task = TASKS.get(slug)

    if task is None:
        return render(request, 'tasks/detail.html', {
            'task': {
                'title': 'Страница не найдена',
                'description': 'Такого раздела не существует.',
            },
            'slug': slug,
            'result': None,
            'error': None,
            'graph_data': None,
        })

    result = None
    error = None
    graph_data = None

    if request.method == 'POST':
        try:
            if slug == 'algebra':
                a = number(request, 'a')
                b = number(request, 'b')
                c = number(request, 'c')

                if a == 0:
                    raise ValueError('Коэффициент a не должен быть равен нулю.')

                d = b ** 2 - 4 * a * c

                if d > 0:
                    x1 = (-b + math.sqrt(d)) / (2 * a)
                    x2 = (-b - math.sqrt(d)) / (2 * a)

                    result = make_result([
                        ('Дискриминант', d),
                        ('Первый корень', x1),
                        ('Второй корень', x2),
                    ])

                elif d == 0:
                    x = -b / (2 * a)

                    result = make_result([
                        ('Дискриминант', d),
                        ('Единственный корень', x),
                    ])

                else:
                    real = -b / (2 * a)
                    imaginary = math.sqrt(-d) / abs(2 * a)

                    result = make_result([
                        ('Дискриминант', d),
                        ('Первый комплексный корень',
                         f'{fmt(real)} + {fmt(imaginary)}i'),
                        ('Второй комплексный корень',
                         f'{fmt(real)} - {fmt(imaginary)}i'),
                    ])

            elif slug == 'statistics':
                text = request.POST.get('numbers', '').strip()

                if not text:
                    raise ValueError('Введите числа через пробел.')

                numbers = [
                    float(item.replace(',', '.'))
                    for item in text.split()
                ]

                result = make_result([
                    ('Количество чисел', len(numbers)),
                    ('Среднее арифметическое', statistics.mean(numbers)),
                    ('Медиана', statistics.median(numbers)),
                    ('Минимум', min(numbers)),
                    ('Максимум', max(numbers)),
                    ('Размах', max(numbers) - min(numbers)),
                ])

            elif slug == 'graphs':
                a = number(request, 'a')
                b = number(request, 'b')
                c = number(request, 'c')

                points = []

                for x in range(-10, 11):
                    y = a * x ** 2 + b * x + c
                    points.append({'x': x, 'y': y})

                graph_data = {
                    'labels': [p['x'] for p in points],
                    'values': [p['y'] for p in points],
                }

                result = make_result([
                    ('Функция', f'y = {fmt(a)}x² + {fmt(b)}x + {fmt(c)}'),
                    ('Количество построенных точек', len(points)),
                ])

            elif slug == 'matrices':
                a11 = number(request, 'a11')
                a12 = number(request, 'a12')
                a21 = number(request, 'a21')
                a22 = number(request, 'a22')

                b11 = number(request, 'b11')
                b12 = number(request, 'b12')
                b21 = number(request, 'b21')
                b22 = number(request, 'b22')

                operation = request.POST.get('operation', 'add')

                if operation == 'add':
                    name = 'Сложение'
                    matrix = [
                        [a11 + b11, a12 + b12],
                        [a21 + b21, a22 + b22],
                    ]

                elif operation == 'subtract':
                    name = 'Вычитание'
                    matrix = [
                        [a11 - b11, a12 - b12],
                        [a21 - b21, a22 - b22],
                    ]

                elif operation == 'multiply':
                    name = 'Умножение'
                    matrix = [
                        [
                            a11 * b11 + a12 * b21,
                            a11 * b12 + a12 * b22,
                        ],
                        [
                            a21 * b11 + a22 * b21,
                            a21 * b12 + a22 * b22,
                        ],
                    ]

                else:
                    raise ValueError('Выберите операцию.')

                result = make_result([
                    ('Операция', name),
                    ('Первая строка результата',
                     f'{fmt(matrix[0][0])}; {fmt(matrix[0][1])}'),
                    ('Вторая строка результата',
                     f'{fmt(matrix[1][0])}; {fmt(matrix[1][1])}'),
                ])

            if result is not None:
                save_calculation(request, task, result)

        except (ValueError, TypeError, ZeroDivisionError) as e:
            error = str(e)

    return render(request, 'tasks/detail.html', {
        'task': task,
        'slug': slug,
        'result': result,
        'error': error,
        'graph_data': graph_data,
    })


def history(request):
    records = CalculationHistory.objects.all()

    return render(request, 'tasks/history.html', {
        'records': records
    })


def delete_history(request, record_id):
    if request.method == 'POST':
        CalculationHistory.objects.filter(id=record_id).delete()

    return redirect('history')
