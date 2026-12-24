#!/bin/sh
# Packages the extension as tex-manager.vsix for local install (a zip with two manifest files); no npm needed.
# For the Marketplace use: npx @vscode/vsce package --no-dependencies
set -e
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
mkdir "$tmp/extension"
cp "$here/package.json" "$here/extension.js" "$here/parse.js" "$here/library.js" "$here/manager.js" "$here/links.js" "$here/refs.js" "$here/project.js" "$here/insert.js" "$here/changes.js" "$here/overleaf.js" "$here/verify.js" "$here/checks.js" "$here/table.js" "$here/tableEditor.js" "$here/zotero.js" "$here/diagrams.js" "$here/libraryPanel.js" "$here/icon.png" "$tmp/extension/"
version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$here/package.json")
publisher=$(sed -n 's/.*"publisher": *"\([^"]*\)".*/\1/p' "$here/package.json")
cat > "$tmp/extension.vsixmanifest" <<XML
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="tex-manager" Version="$version" Publisher="$publisher"/>
    <DisplayName>TeX Manager</DisplayName>
    <Description>References, templates and cross-references for LaTeX.</Description>
    <Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.89.0"/></Properties>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icon.png" Addressable="true"/></Assets>
</PackageManifest>
XML
cat > "$tmp/[Content_Types].xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="json" ContentType="application/json"/>
  <Default Extension="js" ContentType="application/javascript"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="vsixmanifest" ContentType="text/xml"/>
</Types>
XML
rm -f "$here/tex-manager.vsix"
(cd "$tmp" && zip -qr "$here/tex-manager.vsix" .)
rm -rf "$tmp"
echo "$here/tex-manager.vsix"
