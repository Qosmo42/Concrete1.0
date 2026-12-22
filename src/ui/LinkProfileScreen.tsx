import type { ProfileMeta } from '../lib/vault';
import { Icon } from './Icon';

interface LinkProfileScreenProps {
  username: string;
  profiles: ProfileMeta[];
  onPick: (profileId: string) => void;
  onCreateNew: () => void;
  onLogout: () => void;
  onOpenPrivacy: () => void;
}

/** После входа: привязать существующие локальные карты к аккаунту или начать с чистого листа. */
export function LinkProfileScreen({
  username,
  profiles,
  onPick,
  onCreateNew,
  onLogout,
  onOpenPrivacy
}: LinkProfileScreenProps) {
  return (
    <div class="lock-screen">
      <div class="lock-card" role="main" aria-labelledby="link-title">
        <div class="lock-icon" aria-hidden="true">
          <Icon name="shield" size={34} />
        </div>
        <h1 id="link-title">Сохранённые карты</h1>
        <p class="lock-sub">
          Вы вошли как «{username}». На этом устройстве уже есть зашифрованные профили. Выберите
          свой, чтобы открыть его по PIN-коду, или создайте новое хранилище.
        </p>

        <div class="profile-list account-link-list">
          {profiles.map((profile) => (
            <div class="profile-row" key={profile.id}>
              <div class="profile-main">
                <span class="profile-name">{profile.name}</span>
                <span class="profile-badge">
                  {profile.createdAt
                    ? `создан ${new Date(profile.createdAt).toLocaleDateString('ru-RU')}`
                    : 'сохранённые карты'}
                </span>
              </div>
              <button
                type="button"
                class="btn btn-primary btn-small"
                onClick={() => onPick(profile.id)}
              >
                Открыть по PIN
              </button>
            </div>
          ))}
        </div>

        <p class="lock-hint">
          Профиль остаётся защищён своим PIN-кодом: одного пароля аккаунта недостаточно, чтобы
          увидеть карты. Если PIN забыт, карты восстановить нельзя.
        </p>

        <button type="button" class="btn btn-secondary btn-small" onClick={onCreateNew}>
          Создать новое хранилище
        </button>
        <button type="button" class="link-btn" onClick={onLogout}>
          Выйти из аккаунта
        </button>
        <button type="button" class="link-btn lock-reset-link" onClick={onOpenPrivacy}>
          Политика конфиденциальности
        </button>
      </div>
    </div>
  );
}
