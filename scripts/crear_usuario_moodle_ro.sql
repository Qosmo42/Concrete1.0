-- ==============================================================================
-- Provisionamiento de usuario SOLO LECTURA para Shiro-ls en MariaDB/MySQL Moodle
-- Ejecutar una sola vez como administrador de MariaDB en la KAMRUI E3B:
--   sudo mariadb < scripts/crear_usuario_moodle_ro.sql
--
-- Antes de ejecutar, ajusta si es necesario:
--   1. El nombre de la base de datos de Moodle (por defecto `moodle`)
--   2. El prefijo de tablas (por defecto `mdl_`, revisar $CFG->prefix en config.php)
--   3. La contraseña segura para 'shiro_auth' (colocar la misma en /etc/shiro-ls/auth.env)
-- ==============================================================================

CREATE USER IF NOT EXISTS 'shiro_auth'@'127.0.0.1'
  IDENTIFIED BY 'CAMBIAR_POR_CONTRASEÑA_LARGA_Y_ALEATORIA';

CREATE USER IF NOT EXISTS 'shiro_auth'@'localhost'
  IDENTIFIED BY 'CAMBIAR_POR_CONTRASEÑA_LARGA_Y_ALEATORIA';

-- Principio de mínimo privilegio: exclusivamente SELECT en las 5 tablas necesarias
GRANT SELECT ON `moodle`.`mdl_user`             TO 'shiro_auth'@'127.0.0.1', 'shiro_auth'@'localhost';
GRANT SELECT ON `moodle`.`mdl_role`             TO 'shiro_auth'@'127.0.0.1', 'shiro_auth'@'localhost';
GRANT SELECT ON `moodle`.`mdl_role_assignments` TO 'shiro_auth'@'127.0.0.1', 'shiro_auth'@'localhost';
GRANT SELECT ON `moodle`.`mdl_context`          TO 'shiro_auth'@'127.0.0.1', 'shiro_auth'@'localhost';
GRANT SELECT ON `moodle`.`mdl_config`           TO 'shiro_auth'@'127.0.0.1', 'shiro_auth'@'localhost';

FLUSH PRIVILEGES;

-- Verificación rápida de privilegios asignados:
SHOW GRANTS FOR 'shiro_auth'@'127.0.0.1';
