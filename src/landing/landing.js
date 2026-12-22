// Mejoras progresivas: la página funciona igual sin este archivo.

// Refleja el estado de error para lectores de pantalla, solo tras interactuar.
const form = document.querySelector('#demo');
const sync = (field) => field.setAttribute('aria-invalid', String(field.matches(':user-invalid')));
for (const type of ['blur', 'input']) {
  form.addEventListener(type, (e) => e.target.matches('input') && sync(e.target), true);
}
form.addEventListener('invalid', (e) => sync(e.target), true);

// Abre el correo con el mensaje preparado (un action "mailto:" cuenta como contenido no seguro).
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const { nombre, correo, mensaje } = form.elements;
  const body = `Nombre: ${nombre.value}\nCorreo: ${correo.value}\n\n${mensaje.value}`;
  location.href = `mailto:${form.dataset.mail}?subject=${encodeURIComponent('Demostración de Incidencias360')}&body=${encodeURIComponent(body)}`;
});

// Cierra el menú móvil al elegir un apartado.
const menu = document.querySelector('#menu');
menu.addEventListener('click', (e) => {
  if (e.target.closest('a') && menu.matches(':popover-open')) menu.hidePopover();
});
