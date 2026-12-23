import { languages, line, type Lang } from "../shared/stories";
export const words = {
  wait: line(
    "Too many attempts. Wait a minute and try again.",
    "Zu viele Versuche. Warte kurz und versuch es noch einmal.",
    "Слишком много попыток. Подождите минуту.",
    "Забагато спроб. Зачекайте хвилину.",
    "Demasiados intentos. Espera un minuto.",
  ),
  weak: line(
    "Choose a stronger password.",
    "Wähle ein stärkeres Passwort.",
    "Придумайте пароль посложнее.",
    "Вигадайте складніший пароль.",
    "Elige una contraseña más segura.",
  ),
  taken: line(
    "This email already has an account.",
    "Für diese E-Mail gibt es schon ein Konto.",
    "На эту почту уже есть аккаунт.",
    "На цю пошту вже є акаунт.",
    "Ya hay una cuenta con este correo.",
  ),
  wrongCode: line(
    "That code is wrong or has expired.",
    "Der Code ist falsch oder abgelaufen.",
    "Код неверный или устарел.",
    "Код неправильний або застарів.",
    "El código no es correcto o ha caducado.",
  ),
  wrongLogin: line(
    "Wrong email or password.",
    "E-Mail oder Passwort ist falsch.",
    "Неверная почта или пароль.",
    "Неправильна пошта або пароль.",
    "Correo o contraseña incorrectos.",
  ),
  atLeast: line(
    "At least 8 characters",
    "Mindestens 8 Zeichen",
    "Не меньше 8 символов",
    "Щонайменше 8 символів",
    "Al menos 8 caracteres",
  ),
  sentTo: line(
    "We sent a code to",
    "Der Code ist unterwegs an",
    "Код отправлен на",
    "Код надіслано на",
    "Hemos enviado un código a",
  ),
  next: line("Continue", "Weiter", "Продолжить", "Продовжити", "Continuar"),
  savePassword: line(
    "Save and sign in",
    "Speichern und anmelden",
    "Сохранить и войти",
    "Зберегти й увійти",
    "Guardar y entrar",
  ),
  resetTitle: line(
    "Reset password",
    "Passwort zurücksetzen",
    "Сброс пароля",
    "Скидання пароля",
    "Restablecer contraseña",
  ),
  newPassword: line(
    "New password",
    "Neues Passwort",
    "Новый пароль",
    "Новий пароль",
    "Nueva contraseña",
  ),
  forgot: line(
    "Forgot password?",
    "Passwort vergessen?",
    "Забыли пароль?",
    "Забули пароль?",
    "¿Olvidaste la contraseña?",
  ),
  inApp: line(
    "Continue in the app",
    "In der App weiter",
    "Продолжить в приложении",
    "Продовжити в застосунку",
    "Seguir en la aplicación",
  ),
  spent: line(
    "That’s all for today. New messages at",
    "Für heute ist Schluss. Neue Nachrichten um",
    "На сегодня всё. Новые сообщения в",
    "На сьогодні все. Нові повідомлення о",
    "Por hoy es todo. Nuevos mensajes a las",
  ),
  terms: line("Terms", "Nutzungsbedingungen", "Условия", "Умови", "Términos"),
  android: line(
    "Lunivo for Android",
    "Lunivo für Android",
    "Lunivo для Android",
    "Lunivo для Android",
    "Lunivo para Android",
  ),
  menu: line("Account", "Konto", "Аккаунт", "Акаунт", "Cuenta"),
  cancel: line("Cancel", "Abbrechen", "Отмена", "Скасувати", "Cancelar"),
  guestStays: line(
    "Your guest chats won’t move to the account.",
    "Deine Gast-Chats werden nicht ins Konto übernommen.",
    "Гостевые чаты в аккаунт не перейдут.",
    "Гостьові чати до акаунта не перейдуть.",
    "Tus chats de invitado no pasarán a la cuenta.",
  ),
  leaveTitle: line(
    "Sign out?",
    "Abmelden?",
    "Выйти?",
    "Вийти?",
    "¿Cerrar sesión?",
  ),
  previewOnly: line(
    "Only today’s picks are shown here. Start as a guest or sign in to search everyone.",
    "Hier siehst du nur die heutige Auswahl. Starte als Gast oder melde dich an, um alle zu durchsuchen.",
    "Здесь только подборка дня. Чтобы искать среди всех, войдите или начните без аккаунта.",
    "Тут лише добірка дня. Щоб шукати серед усіх, увійдіть або почніть без акаунта.",
    "Aquí solo aparece la selección de hoy. Entra como invitado o inicia sesión para buscar en todos.",
  ),
  searchAll: line(
    "Search all characters",
    "Alle Figuren durchsuchen",
    "Искать среди всех",
    "Шукати серед усіх",
    "Buscar en todos",
  ),
  asGuest: line(
    "Chat without an account",
    "Ohne Konto chatten",
    "Начать без аккаунта",
    "Почати без акаунта",
    "Chatear sin cuenta",
  ),
  guest: line("Guest", "Gast", "Гость", "Гість", "Invitado"),
  left: line(
    "Messages left",
    "Nachrichten übrig",
    "Осталось сообщений",
    "Залишилося повідомлень",
    "Mensajes disponibles",
  ),
  guestNotice: line(
    "10 messages a day, no sign-up. The replies are written by AI. Your chats stay in this browser for 30 days.",
    "10 Nachrichten am Tag, ohne Anmeldung. Die Antworten schreibt eine KI. Deine Chats bleiben 30 Tage in diesem Browser.",
    "10 сообщений в день без регистрации. Отвечает ИИ. Чаты останутся в этом браузере на 30 дней.",
    "10 повідомлень на день без реєстрації. Відповідає ШІ. Чати залишаться в цьому браузері на 30 днів.",
    "10 mensajes al día sin registrarte. Responde una IA. Tus chats se quedan en este navegador 30 días.",
  ),
  leaveGuest: line(
    "You won’t be able to open these guest chats again.",
    "Diese Gast-Chats kannst du danach nicht mehr öffnen.",
    "Открыть эти гостевые чаты снова не получится.",
    "Відкрити ці гостьові чати знову не вийде.",
    "No podrás volver a abrir estos chats de invitado.",
  ),
  resetAt: line("new ones at", "neue um", "новые в", "нові о", "nuevos a las"),
  signIn: line("Sign in", "Anmelden", "Войти", "Увійти", "Iniciar sesión"),
  register: line(
    "Create account",
    "Registrieren",
    "Регистрация",
    "Реєстрація",
    "Crear cuenta",
  ),
  logout: line("Sign out", "Abmelden", "Выйти", "Вийти", "Cerrar sesión"),
  password: line("Password", "Passwort", "Пароль", "Пароль", "Contraseña"),
  sendCode: line(
    "Send code",
    "Code senden",
    "Отправить код",
    "Надіслати код",
    "Enviar código",
  ),
  code: line(
    "Email code",
    "Code aus der E-Mail",
    "Код из письма",
    "Код із листа",
    "Código del correo",
  ),
  verify: line(
    "Verify code",
    "Code prüfen",
    "Проверить код",
    "Перевірити код",
    "Verificar código",
  ),
  notice: line(
    "Use the same account as in the app. Your chats will be here too.",
    "Nutze dasselbe Konto wie in der App. Deine Chats sind dann auch hier.",
    "Войдите в тот же аккаунт, что и в приложении. Чаты будут и здесь.",
    "Увійдіть у той самий акаунт, що й у застосунку. Чати будуть і тут.",
    "Usa la misma cuenta que en la aplicación. Tus chats también estarán aquí.",
  ),
  privacy: line(
    "Privacy",
    "Datenschutz",
    "Конфиденциальность",
    "Конфіденційність",
    "Privacidad",
  ),
  close: line("Close", "Schließen", "Закрыть", "Закрити", "Cerrar"),
  ai: line(
    "The replies are written by AI",
    "Die Antworten schreibt eine KI",
    "Отвечает ИИ",
    "Відповідає ШІ",
    "Responde una IA",
  ),
  failed: line(
    "Something went wrong. Try again.",
    "Etwas ist schiefgelaufen. Versuch es noch einmal.",
    "Что-то пошло не так. Попробуйте ещё раз.",
    "Щось пішло не так. Спробуйте ще раз.",
    "Algo ha fallado. Inténtalo de nuevo.",
  ),
  expired: line(
    "Session expired. Sign in again.",
    "Sitzung abgelaufen. Bitte erneut anmelden.",
    "Сессия истекла. Войдите ещё раз.",
    "Сесія закінчилася. Увійдіть знову.",
    "Sesión caducada. Vuelve a iniciar sesión.",
  ),
  limit: line(
    "Limit reached. Try again later.",
    "Limit erreicht. Bitte später erneut versuchen.",
    "Достигнут лимит. Попробуйте позже.",
    "Ліміт вичерпано. Спробуйте пізніше.",
    "Límite alcanzado. Inténtalo más tarde.",
  ),
  more: line(
    "Load more",
    "Mehr laden",
    "Показать ещё",
    "Показати ще",
    "Ver más",
  ),
  older: line(
    "Earlier messages",
    "Ältere Nachrichten",
    "Ранние сообщения",
    "Попередні повідомлення",
    "Mensajes anteriores",
  ),
  paused: line("Paused", "Pausiert", "На паузе", "На паузі", "En pausa"),
  resume: line("Resume", "Fortsetzen", "Продолжить", "Продовжити", "Continuar"),
  subscribed: line(
    "Chatting on the web needs a Lunivo subscription.",
    "Für den Chat im Web brauchst du ein Lunivo-Abo.",
    "Для чата в вебе нужна подписка Lunivo.",
    "Для чату у вебі потрібна підписка Lunivo.",
    "Para chatear en la web necesitas una suscripción a Lunivo.",
  ),
  image: line(
    "Picture from the app",
    "Bild aus der App",
    "Картинка из приложения",
    "Зображення із застосунку",
    "Imagen de la aplicación",
  ),
  pause: line("Pause", "Pausieren", "Пауза", "Пауза", "Pausar"),
};
export const links = {
  android: "https://play.google.com/store/apps/details?id=com.lvsmsmch.aichat",
  privacy: "https://lunivo.q7apps.online/privacy/",
  terms: "https://lunivo.q7apps.online/terms/",
};
export function browserLanguage(): Lang {
  for (const tag of navigator.languages) {
    const code = tag.slice(0, 2).toLowerCase();
    if (languages.some((l) => l === code)) return code as Lang;
  }
  return "en";
}
export class LiveError extends Error {
  constructor(public status: number) {
    super("Request failed");
  }
}
export async function post(data: object, signal?: AbortSignal) {
  const response = await fetch("/api/live", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Lunivo": "1" },
    body: JSON.stringify(data),
    signal,
    cache: "no-store",
  });
  if (!response.ok) throw new LiveError(response.status);
  return response;
}
export async function request<T>(
  action: string,
  fields: object = {},
  signal?: AbortSignal,
): Promise<T> {
  return (await post({ action, ...fields }, signal)).json();
}
