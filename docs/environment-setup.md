# <img src="images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Environment setup

<p align="center">
  <a href="https://kie.apache.org/"><img src="images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> What to install, and how to set up Maven, so the generated Apache KIE projects build from Maven Central alone.

---
<sub>**01 · PREREQUISITES**</sub>

## Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| JDK | 21 (17 or later works for KIE 10; the templates compile for 21) | Everything |
| Apache Maven | 3.9 | Everything |
| Python | 3.8 or later, standard library only | `scripts/scaffold.py` |
| Claude Code | current | Running the skills |
| Podman or Docker | any recent | Optional: container images, Quarkus dev services |
| VS Code with the Apache KIE editors extension | current | Optional: editing DMN, BPMN and DRL with diagrams |

Check them:

```bash
java -version      # openjdk 21
mvn -version       # Apache Maven 3.9.x
python3 --version
```

---
<sub>**02 · MAVEN: CENTRAL ONLY**</sub>

## Maven: use Maven Central only

Apache KIE 10 is published on Maven Central. The projects need nothing else, so a clean setup has no extra repositories.

> **Warning**
> A `~/.m2/settings.xml` that activates a vendor-specific or corporate repository profile can break the build: Maven asks that repository first, fails on certificates or unknown artifacts, and may resolve a different build of a library. Before using these templates, make sure no such profile is active, or build with a separate settings file as below.

A minimal settings file that uses Maven Central only (save it as `~/clean-settings.xml`, or anywhere you like):

```xml
<settings xmlns="http://maven.apache.org/SETTINGS/1.2.0">
  <mirrors>
    <mirror>
      <id>central-only</id>
      <mirrorOf>*</mirrorOf>
      <url>https://repo1.maven.org/maven2</url>
    </mirror>
  </mirrors>
</settings>
```

Use it with the `-s` flag:

```bash
mvn -s ~/clean-settings.xml -q test
scripts/verify-templates.sh ~/clean-settings.xml
```

Add `<localRepository>` to the file if you want the build cache somewhere other than `~/.m2/repository`.

### Embedded projects read Maven settings too

The embedded engine finds a project on the classpath, and in some cases resolves artifacts with its own Maven client, reading `~/.m2/settings.xml` itself. If you see warnings about a repository you do not use, point the engine at the clean file:

```bash
mvn -s ~/clean-settings.xml test -Dkie.maven.settings.custom=$HOME/clean-settings.xml
```

The embedded templates also generate `META-INF/maven/<group>/<artifact>/pom.properties` into `target/classes` (a small filtered resource in the `pom.xml`), which stops the engine from parsing the project POM at run time.

---
<sub>**03 · THE ENGINE ADAPTORS**</sub>

## The engine adaptors (embedded projects)

Embedded projects depend on `com.rulesninja.rules:rules-engine-adaptors`, the Rules Ninja library that wraps the Drools KIE session API and the DMN runtime. Build it once into your local Maven repository:

```bash
cd kie-drools-engine-adaptors
mvn -s ~/clean-settings.xml install
```

Kogito projects (Quarkus and Spring Boot) do not use the adaptors.

---
<sub>**04 · QUARKUS AND SPRING BOOT TOOLING**</sub>

## Quarkus and Spring Boot tooling

You do not need a CLI to build the generated projects: Maven does everything. These help day to day:

- **Quarkus:** `mvn quarkus:dev` starts live coding with the Dev UI at `http://localhost:8080/q/dev`. The optional Quarkus CLI (`quarkus dev`) does the same. Swagger UI is at `/q/swagger-ui`.
- **Spring Boot:** `mvn spring-boot:run` starts the service. The actuator health endpoint is at `/actuator/health`. The optional Spring Boot CLI is not needed.
- **Containers:** Quarkus builds a container image with `quarkus-container-image-jib` or the Docker or Podman extensions. Nothing in the templates requires a container runtime to test.

---
<sub>**05 · EDITORS**</sub>

## Editors

Install the **Apache KIE editors** extension in VS Code to open `.dmn` and `.bpmn` files as diagrams and `.drl` files with highlighting. The templates ship their DMN and BPMN with diagrams, so they open ready to use. For a model written by hand, `tools/add_dmndi.py` and `tools/add_bpmndi.py` add the layout (see [Tools](../tools/README.md)).

---
<sub>**06 · CHECK THE SETUP**</sub>

## Check the setup

```bash
scripts/scaffold.py --kind rules --runtime kogito-quarkus --name setup-check --out /tmp/setup-check
cd /tmp/setup-check && mvn -s ~/clean-settings.xml -q test
```

If that passes, every skill will work. If it fails to resolve artifacts, re-read the Maven section above first.
