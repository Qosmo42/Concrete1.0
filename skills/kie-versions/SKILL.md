---
name: kie-versions
description: Find the latest Apache KIE (Drools, DMN, Kogito) release and upgrade an existing KIE project to it. Use when the user asks "what is the latest Drools or KIE version", "upgrade my Drools project", "bump the KIE version", "update Kogito", "which Quarkus or Spring Boot version does Kogito use", or "are my KIE dependencies current".
---

# Find and bump the Apache KIE version

Apache KIE releases Drools, the DMN engine and Kogito together under **one version number** (for example `10.2.0`). Projects made by the Rules Ninja skills keep that number in one place, `kie.version` in `pom.xml`, and import Maven BOMs, so a bump is a small, mechanical change.

## 1. Locate the toolkit

```bash
KDS_HOME=""
for c in "${KIE_DROOLS_SKILLS_HOME:-}" "${CLAUDE_PLUGIN_ROOT:-}" \
         "$(cat "${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}/.kie-drools-skills-home" 2>/dev/null)" \
         "${CLAUDE_SKILL_DIR:-/nonexistent}/../.."; do
  if [ -n "$c" ] && [ -f "$c/scripts/scaffold.py" ]; then KDS_HOME="$(cd -P "$c" && pwd -P)"; break; fi
done
echo "KDS_HOME=${KDS_HOME:-NOT FOUND}"
```

`KDS_HOME` is the root of the kie-drools-skills repository (it holds `scripts/`, `templates/` and `docs/`). The lookup tries, in order: the `KIE_DROOLS_SKILLS_HOME` variable, the plugin root (when installed as a plugin), the marker file that `install.sh` writes next to the linked skills, and the skill's own directory (`skills/<name>/../..`, which works through the symlink). If it prints `NOT FOUND`, ask the user where they cloned kie-drools-skills, or to run its `install.sh`.

## 2. Find the latest release

```bash
"$KDS_HOME/scripts/latest-kie-version.sh"             # the latest release, for example 10.2.0
"$KDS_HOME/scripts/latest-kie-version.sh" --details   # plus the Quarkus and Spring Boot versions it manages
"$KDS_HOME/scripts/latest-kie-version.sh" --all       # every release on Maven Central
```

The script reads `https://repo1.maven.org/maven2/org/drools/drools-bom/maven-metadata.xml`. If Maven Central cannot be reached it exits non-zero; say so, and do not guess a version.

## 3. Bump an existing project

1. Read the project's `pom.xml`: `kie.version` is the KIE version; Kogito projects also carry `quarkus.version` or `spring.boot.version`; embedded projects carry `rules.engine.adaptors.version`.
2. Run `latest-kie-version.sh <new version> --details` to get the platform versions that release manages.
3. Edit the properties, nothing else:
   - `kie.version` to the new release.
   - `quarkus.version` (Quarkus projects) to the `quarkus=` value, or `spring.boot.version` (Spring Boot projects) to the `spring-boot=` value. The BOM manages both frameworks; only the Maven plugin version is spelled out, and it must equal what the BOM manages.
   - Embedded projects: the engine adaptors are built against one KIE version. If the adaptors project has a release for the new version, update `rules.engine.adaptors.version`; otherwise rebuild the adaptors with the new `drools.version` first.
4. Run `mvn -U -q test` (add `-s <settings.xml>` when the user has a Central-only settings file). `-U` refreshes cached metadata.
5. Report what changed and the test result. If something fails, read the release notes of the new version for removed or renamed artifacts, and fix the specific error (see below).

Do not mix versions: every `org.drools`, `org.kie`, `org.jbpm` and `org.kie.kogito` artifact must come from the same release, which the BOMs guarantee as long as no dependency carries its own `<version>`.

## 4. Check what a project uses today

```bash
grep -nE "kie.version|quarkus.version|spring.boot.version|rules.engine.adaptors.version" pom.xml
mvn -q dependency:tree -Dincludes='org.drools,org.kie,org.jbpm,org.kie.kogito' | head -40
```

Compare `kie.version` with the latest release and tell the user the difference.

## 5. Common bump problems

- **A dependency has no version managed:** an artifact was renamed or moved between releases. Look for it in the BOM: `mvn help:effective-pom | grep -n "<artifactId>name</artifactId>"`.
- **Quarkus build fails after a bump:** `quarkus.version` no longer equals what `kogito-quarkus-bom` manages. Run `latest-kie-version.sh <version> --details` and copy the value.
- **Java level:** KIE 10 needs Java 17 or later; the templates use 21.
- **Two logging bindings in a log:** a dependency added a binding. Libraries and templates use `slf4j-api` only; keep `slf4j-simple` in test scope and let Quarkus or Spring Boot own logging.

