/*
 * Enhanced Chrome Apps — macOS .app Native Messaging Launcher
 *
 * Wraps `host.py` inside a proper signed macOS `.app` bundle
 * (`com.enhanced.chromeapps.host`) so macOS TCC attributes file access to a
 * named app bundle instead of `/usr/bin/env`, allowing the OS to show the
 * standard App Data permission prompt for Google Chrome.
 */

#include <limits.h>
#include <mach-o/dyld.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int main(int argc, char *argv[]) {
  char exe_buf[PATH_MAX];
  uint32_t size = sizeof(exe_buf);
  if (_NSGetExecutablePath(exe_buf, &size) != 0) {
    fprintf(stderr, "Failed to locate executable path\n");
    return 1;
  }

  char resolved[PATH_MAX];
  if (!realpath(exe_buf, resolved)) {
    fprintf(stderr, "Failed to resolve executable path\n");
    return 1;
  }

  /*
   * Executable lives at:
   *   <repo>/native-host/EnhancedChromeAppsHost.app/Contents/MacOS/EnhancedChromeAppsHost
   * Strip 4 path components to reach <repo>/native-host, then append /host.py
   */
  for (int i = 0; i < 4; i++) {
    char *slash = strrchr(resolved, '/');
    if (!slash) {
      fprintf(stderr, "Unexpected bundle layout\n");
      return 1;
    }
    *slash = '\0';
  }

  char script_path[PATH_MAX];
  int written = snprintf(script_path, sizeof(script_path), "%s/host.py", resolved);
  if (written <= 0 || (size_t)written >= sizeof(script_path)) {
    fprintf(stderr, "host.py path too long\n");
    return 1;
  }

  char **new_argv = calloc((size_t)argc + 3, sizeof(char *));
  if (!new_argv) {
    return 1;
  }

  new_argv[0] = "/usr/bin/python3";
  new_argv[1] = "-u";
  new_argv[2] = script_path;
  for (int i = 1; i < argc; i++) {
    new_argv[i + 2] = argv[i];
  }
  new_argv[argc + 2] = NULL;

  execv("/usr/bin/python3", new_argv);
  perror("execv /usr/bin/python3 failed");
  return 1;
}
