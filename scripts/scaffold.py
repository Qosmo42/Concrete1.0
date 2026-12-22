#!/usr/bin/env python3
"""Rules Ninja scaffold: create an Apache KIE (Drools, DMN, Kogito) project from the templates.

Usage:
  scaffold.py --kind rules --runtime kogito-quarkus --name discount-rules --out ./discount-rules

Kinds     : fact-model | rules | decision-model | ruleflow
Runtimes  : embedded | kogito-quarkus | kogito-spring-boot   (fact-model ignores the runtime)

Every {{placeholder}} in file contents and in file names is substituted; the directory name __package__ becomes the
package path.  The target directory must not exist or must be empty.  Python 3 standard library only.
"""
import argparse
import json
import os
import re
import stat
import sys
import urllib.request

HOME = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
TEMPLATES = os.path.join(HOME, 'templates')

KINDS = ['fact-model', 'rules', 'decision-model', 'ruleflow']
RUNTIMES = {
    'embedded': 'embedded', 'kogito-quarkus': 'quarkus', 'quarkus': 'quarkus',
    'kogito-spring-boot': 'spring-boot', 'spring-boot': 'spring-boot', 'springboot': 'spring-boot',
}
RUNTIME_LABEL = {'embedded': 'Embedded (plain Java)', 'quarkus': 'Kogito on Quarkus', 'spring-boot': 'Kogito on Spring Boot'}
KIND_LABEL = {'fact-model': 'Fact model', 'rules': 'Rules (DRL)', 'decision-model': 'Decision model (DMN)',
              'ruleflow': 'Ruleflow (DRL + DMN + stateless BPMN)'}

# Used when Maven Central cannot be reached (and for platform versions of releases checked against the Kogito BOMs)
DEFAULT_KIE_VERSION = '10.2.0'
KNOWN_PLATFORMS = {'10.2.0': {'quarkus': '3.27.2', 'spring-boot': '3.5.10'}}
DEFAULT_ADAPTORS_VERSION = '0.1.1'
JUNIT_VERSION = '5.12.2'
SLF4J_VERSION = '2.0.17'
COMPILER_PLUGIN = '3.14.0'
SUREFIRE_PLUGIN = '3.5.3'
CENTRAL = 'https://repo1.maven.org/maven2'

# The brand images copied into every generated project (its README shows them)
BRAND_IMAGES = ['rules-ninja.svg', 'drools-logo.svg', 'kogito-logo.svg', 'kie.png']

# Directories under templates/_shared that are overlaid on a kind's template (the sample fact classes)
SHARED = {'fact-model': ['model-java'], 'rules': ['model-java'], 'ruleflow': ['model-java']}


def fetch(url, timeout=6):
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.read().decode('utf-8')
    except Exception:
        return None


def latest_kie_version():
    xml = fetch(CENTRAL + '/org/drools/drools-bom/maven-metadata.xml')
    if xml:
        m = re.search(r'<release>([^<]+)</release>', xml)
        if m:
            return m.group(1)
    return None


def platform_versions(kie_version):
    """Quarkus and Spring Boot versions that the Kogito BOMs of this KIE release manage."""
    found = dict(KNOWN_PLATFORMS.get(kie_version, {}))
    if len(found) < 2:
        pom = fetch('%s/org/kie/kogito/kogito-dependencies-bom/%s/kogito-dependencies-bom-%s.pom' % (CENTRAL, kie_version, kie_version))
        if pom:
            q = re.search(r'<version\.io\.quarkus>([^<]+)</version\.io\.quarkus>', pom)
            s = re.search(r'<version\.org\.springframework\.boot>([^<]+)</version\.org\.springframework\.boot>', pom)
            if q:
                found['quarkus'] = q.group(1)
            if s:
                found['spring-boot'] = s.group(1)
    for key, fallback in KNOWN_PLATFORMS[DEFAULT_KIE_VERSION].items():
        if key not in found:
            print('warning: could not determine the %s version for KIE %s, using %s. Check it against the Kogito BOM.'
                  % (key, kie_version, fallback), file=sys.stderr)
            found[key] = fallback
    return found


def title_case(name):
    return ' '.join(w.capitalize() for w in re.split(r'[-_.\s]+', name) if w)


def dmn_namespace(group_id, name):
    parts = group_id.split('.')
    if len(parts) >= 2:
        domain = '.'.join([parts[1], parts[0]])
        path = '/'.join(parts[2:])
    else:
        domain, path = group_id + '.example', ''
    return 'https://%s/%s/dmn/%s' % (domain, path, name) if path else 'https://%s/dmn/%s' % (domain, name)


def is_text(data):
    if b'\0' in data:
        return False
    try:
        data.decode('utf-8')
        return True
    except UnicodeDecodeError:
        return False


PLACEHOLDER = re.compile(r'\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}')


def substitute(text, values, where):
    def repl(m):
        key = m.group(1)
        if key not in values:
            raise SystemExit('error: unknown placeholder {{%s}} in %s' % (key, where))
        return values[key]
    return PLACEHOLDER.sub(repl, text)


def render(src, out, values):
    """Copy a template directory into out, substituting placeholders in names and contents. Returns the file count."""
    created = 0
    for root, dirs, files in os.walk(src):
        dirs.sort()
        rel_root = os.path.relpath(root, src)
        rel_parts = [] if rel_root == '.' else rel_root.split(os.sep)
        out_parts = []
        for part in rel_parts:
            out_parts.extend(values['packagePath'].split('/') if part == '__package__' else [substitute(part, values, root)])
        target_dir = os.path.join(out, *out_parts)
        os.makedirs(target_dir, exist_ok=True)
        for f in sorted(files):
            if f in ('.DS_Store',):
                continue
            with open(os.path.join(root, f), 'rb') as fh:
                data = fh.read()
            fname = substitute(f, values, os.path.join(root, f))
            if is_text(data):
                data = substitute(data.decode('utf-8'), values, os.path.join(root, f)).encode('utf-8')
            dest = os.path.join(target_dir, fname)
            with open(dest, 'wb') as fh:
                fh.write(data)
            os.chmod(dest, os.stat(os.path.join(root, f)).st_mode & (stat.S_IRWXU | stat.S_IRGRP | stat.S_IROTH | stat.S_IXGRP | stat.S_IXOTH))
            created += 1
    return created


def next_steps(kind, runtime, name, out):
    lines = ['', 'Created %s (%s) in %s' % (KIND_LABEL[kind], RUNTIME_LABEL.get(runtime, 'plain Java jar'), out), '', 'Next steps:', '  cd %s' % out]
    if kind == 'fact-model':
        lines += ['  mvn test                 # build and test the jar', '  mvn install              # make it available to rules, decision-model and ruleflow projects']
    elif runtime == 'embedded':
        lines += ['  mvn test                 # runs the sample through the Rules Ninja engine adaptors',
                  '  (the adaptors must be in your local Maven repository: see docs/environment-setup.md)']
    elif runtime == 'quarkus':
        lines += ['  mvn test                 # QuarkusTest calls the generated REST endpoints',
                  '  mvn quarkus:dev          # Dev UI at http://localhost:8080/q/dev, Swagger UI at /q/swagger-ui']
    else:
        lines += ['  mvn test                 # SpringBootTest calls the generated REST endpoints',
                  '  mvn spring-boot:run      # then open http://localhost:8080/swagger-ui.html or POST to the endpoints']
    return '\n'.join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description='Create an Apache KIE project from the Rules Ninja templates.')
    ap.add_argument('--kind', choices=KINDS, help='project kind')
    ap.add_argument('--runtime', default='embedded', help='embedded | kogito-quarkus | kogito-spring-boot (default: embedded; ignored for fact-model)')
    ap.add_argument('--name', help='project name, used as the Maven artifactId (lower case, digits and hyphens)')
    ap.add_argument('--group-id', default='com.rulesninja.rules', help='Maven groupId (default: com.rulesninja.rules)')
    ap.add_argument('--package', help='base Java package (default: the group id)')
    ap.add_argument('--version', default='0.1.0', help='project version (default: 0.1.0)')
    ap.add_argument('--kie-version', default='latest', help='Apache KIE version, or "latest" to ask Maven Central (default: latest)')
    ap.add_argument('--adaptors-version', default=DEFAULT_ADAPTORS_VERSION, help='version of rules-engine-adaptors for embedded projects')
    ap.add_argument('--out', help='target directory (default: ./<name>)')
    ap.add_argument('--templates', default=TEMPLATES, help='templates directory (default: the one next to this script)')
    ap.add_argument('--list', action='store_true', help='list the available kind and runtime combinations')
    ap.add_argument('--quiet', action='store_true', help='do not print the next steps')
    args = ap.parse_args(argv)

    if args.list:
        for kind in KINDS:
            variants = sorted(d for d in os.listdir(os.path.join(args.templates, kind)) if os.path.isdir(os.path.join(args.templates, kind, d)))
            print('%-15s %s' % (kind, ', '.join(variants)))
        return 0

    if not args.kind or not args.name:
        ap.error('--kind and --name are required')
    if not re.fullmatch(r'[a-z][a-z0-9]*(-[a-z0-9]+)*', args.name):
        ap.error('--name must be lower case letters, digits and single hyphens, starting with a letter (for example discount-rules)')
    if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*', args.group_id):
        ap.error('--group-id must look like com.example.rules')
    package = args.package or args.group_id
    if not re.fullmatch(r'[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)*', package):
        ap.error('--package must be a lower case Java package such as com.rulesninja.rules')

    if args.kind == 'fact-model':
        variant, runtime = 'jar', 'jar'
    else:
        if args.runtime not in RUNTIMES:
            ap.error('--runtime must be one of: embedded, kogito-quarkus, kogito-spring-boot')
        variant = RUNTIMES[args.runtime]
        runtime = variant
    src = os.path.join(args.templates, args.kind, variant)
    if not os.path.isdir(src):
        ap.error('no template for %s / %s in %s' % (args.kind, variant, args.templates))

    out = os.path.abspath(args.out or args.name)
    if os.path.exists(out) and (not os.path.isdir(out) or os.listdir(out)):
        print('error: %s already exists and is not empty; refusing to overwrite it.' % out, file=sys.stderr)
        return 2

    kie_version = args.kie_version
    if kie_version == 'latest':
        kie_version = latest_kie_version()
        if not kie_version:
            kie_version = DEFAULT_KIE_VERSION
            print('warning: Maven Central is not reachable, using KIE %s' % kie_version, file=sys.stderr)
    platforms = platform_versions(kie_version) if runtime in ('quarkus', 'spring-boot') else {}

    values = {
        'name': args.name,
        'title': title_case(args.name),
        'groupId': args.group_id,
        'package': package,
        'packagePath': package.replace('.', '/'),
        'version': args.version,
        'kieVersion': kie_version,
        'quarkusVersion': platforms.get('quarkus', KNOWN_PLATFORMS[DEFAULT_KIE_VERSION]['quarkus']),
        'springBootVersion': platforms.get('spring-boot', KNOWN_PLATFORMS[DEFAULT_KIE_VERSION]['spring-boot']),
        'adaptorsVersion': args.adaptors_version,
        'junitVersion': JUNIT_VERSION,
        'slf4jVersion': SLF4J_VERSION,
        'compilerPluginVersion': COMPILER_PLUGIN,
        'surefirePluginVersion': SUREFIRE_PLUGIN,
    }
    values.update({
        'dmnNamespace': dmn_namespace(args.group_id, args.name),
        'kind': args.kind,
        'kindLabel': KIND_LABEL[args.kind],
        'runtimeLabel': RUNTIME_LABEL.get(runtime, 'Plain Java jar'),
    })

    created = 0
    sources = [src] + [os.path.join(args.templates, '_shared', d) for d in SHARED.get(args.kind, [])]
    for src_dir in sources:
        created += render(src_dir, out, values)
    # Every generated project carries the brand images its README refers to
    images_src = os.path.join(HOME, 'docs', 'images')
    if os.path.isdir(images_src):
        images_out = os.path.join(out, 'docs', 'images')
        os.makedirs(images_out, exist_ok=True)
        for img in BRAND_IMAGES:
            if not os.path.isfile(os.path.join(images_src, img)):
                continue
            with open(os.path.join(images_src, img), 'rb') as fh:
                data = fh.read()
            with open(os.path.join(images_out, img), 'wb') as fh:
                fh.write(data)
            created += 1
    if not args.quiet:
        print(next_steps(args.kind, runtime, args.name, out))
        print('  (%d files, KIE %s)' % (created, kie_version))
    return 0


if __name__ == '__main__':
    sys.exit(main())
