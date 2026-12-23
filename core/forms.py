from django import forms


class StyledFormMixin:
    """Aplica as classes do design system aos widgets do formulário.

    Deve vir antes da classe de form na herança:
    ``class MyForm(StyledFormMixin, forms.Form)``.
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for field in self.fields.values():
            widget = field.widget
            self._add_css_class(widget, self._get_css_class(widget))

    def add_error(self, field, error):
        # Todo erro de campo passa por aqui, inclusive os da validação. Ler
        # self.errors no __init__ validaria o form antes de as subclasses
        # terminarem de configurá-lo.
        super().add_error(field, error)
        for name in self.errors:
            if name in self.fields:
                widget = self.fields[name].widget
                self._add_css_class(widget, 'form-input-error')

    @staticmethod
    def _get_css_class(widget):
        if isinstance(widget, forms.Select):
            return 'form-select'
        if isinstance(widget, forms.CheckboxInput):
            return 'form-checkbox'
        # O Django move attrs={'type': 'color'} para widget.input_type.
        if getattr(widget, 'input_type', None) == 'color':
            return 'form-color'
        return 'form-input'

    @staticmethod
    def _add_css_class(widget, css_class):
        classes = widget.attrs.get('class', '').split()
        if css_class not in classes:
            widget.attrs['class'] = ' '.join([*classes, css_class])
