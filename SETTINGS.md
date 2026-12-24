# ReTeX Workshop 0.6.0 Settings Reference

Run **ReTeX: Settings** to edit these options. User settings apply to this machine. Workspace settings can override defaults for a project.

## Engine and Project

| Setting | Default | Scope | Description |
| --- | --- | --- | --- |
| `retex.executable` | `""` | User | Command name or absolute path to the installed ReTeX executable. Leave empty to search PATH. All tools ignore empty and relative PATH entries. |
| `retex.engine` | `"auto"` | Workspace or user | Select a ReTeX mode or a native engine managed by latexmk. Native modes require a local TeX distribution. Options: `auto`, `lualatex`, `pdflatex`, `native-latexmk`, `native-pdflatex`, `native-xelatex`, `native-lualatex`. |
| `retex.rootFile` | `""` | Workspace or user | Root document relative to the workspace folder, such as paper/main.tex. Leave empty to follow % !TeX root or find the nearest root document. |
| `retex.outputDirectory` | `"build/retex"` | Workspace or user | Build directory relative to the root document. Each job gets a subdirectory. Absolute paths and parent directory segments (..) are not allowed. |
| `retex.jobName` | `""` | Workspace or user | Output name without a path or extension. Leave empty to use the root document name. |
| `retex.texLiveYear` | `""` | Workspace or user | TeX Live year, such as 2026. Leave empty for the engine default. |
| `retex.texInputs` | `[]` | Workspace or user | Extra TeX search paths in priority order. Supports relative paths, // and ${workspaceFolder}. |
| `retex.native.latexmkPath` | `"latexmk"` | User | Command name or absolute path to latexmk for native builds. Engines and helper tools are located via PATH. |
| `retex.engineCycle` | `[]` | Workspace or user | Engine order for the status bar switcher. Choose at least two modes, such as auto and native-xelatex. Otherwise all modes are included. Select Engine always lists every mode. |

## Build and Watch

| Setting | Default | Scope | Description |
| --- | --- | --- | --- |
| `retex.autoBuild` | `true` | Workspace or user | Build when a TeX or BibTeX file is saved. Consecutive saves are grouped into one build. |
| `retex.buildDelay` | `100` | Workspace or user | Delay in milliseconds before starting a build after the last save. Minimum: 0. Maximum: 60000. |
| `retex.watchOnBuild` | `false` | Workspace or user | Start retex --watch on manual builds to rebuild when dependencies change. Requires Auto mode. Use Stop Build or Watch to stop it. |
| `retex.checkpointMs` | `0` | Workspace or user | Minimum interval between incremental page checkpoints in milliseconds. Set to 0 for the engine default. Minimum: 0. |
| `retex.passes` | `0` | Workspace or user | Maximum typesetting passes. Set to 0 to let the engine decide. One pass may leave unresolved references. Minimum: 0. Maximum: 100. |
| `retex.maxExpansions` | `100000000` | Workspace or user | Maximum macro expansions per pass. Set to 0 for no limit. Minimum: 0. |
| `retex.haltOnError` | `false` | Workspace or user | Stop at the first typesetting error. |
| `retex.draftImages` | `false` | Workspace or user | Replace images with outlines to speed up builds of image-heavy documents. |
| `retex.timeoutMs` | `0` | Workspace or user | Time limit in milliseconds for each build, export or rebuild in watch mode. Set to 0 for no limit. Minimum: 0. Maximum: 2147483647. |
| `retex.symbols` | `true` | Workspace or user | Index citations, labels and sections. Disable to reduce data transfer and parsing for large documents. |
| `retex.recorder` | `true` | Workspace or user | Write a .fls dependency file. Compatibility modes enable this automatically when symbol indexing is on. |
| `retex.externalDocuments` | `true` | Workspace or user | Build external documents referenced by literal xr or xr-hyper paths in the workspace. Auxiliary files are kept separate. If disabled, supply your own .aux files. |
| `retex.externalRounds` | `4` | Workspace or user | Maximum rounds for documents that reference each other. Independent of the pass limit for each document. Minimum: 1. Maximum: 10. |

## Packages and Environment

| Setting | Default | Scope | Description |
| --- | --- | --- | --- |
| `retex.offline` | `true` | User | Prevent ReTeX from downloading packages. Only User Settings can change this option. |
| `retex.readLatexmkrc` | `true` | User | Allow ReTeX to read supported project settings. Native latexmk starts with -norc and loads only approved project files. Disable to ignore project latexmkrc files in both modes. |
| `retex.ctexFontset` | `"auto"` | Workspace or user | Use auto to select Fandol for CTeX documents on macOS with ReTeX, fandol to request it explicitly, or document to keep the document settings. Native builds use the document settings. Options: `auto`, `document`, `fandol`. |
| `retex.cacheDirectory` | `""` | User | ReTeX cache directory (RETEX_CACHE). Leave empty for the default location. |
| `retex.repository` | `""` | User | TeX Live package mirror for ReTeX (RETEX_REPOSITORY). |
| `retex.environment` | `{}` | User | Additional environment variables for ReTeX. Supports ${workspaceFolder}, ${rootDir} and ${jobName}. |
| `retex.shellEscape` | `"disabled"` | User | Control whether TeX documents can run system commands. Native builds explicitly request the selected policy. Enable only for trusted documents. Options: `disabled`, `restricted`, `enabled`. |
| `retex.socket` | `false` | User | Allow the Lua socket library in ReTeX and native LuaLaTeX. Disabling this does not block network access by external programs. User Settings only. |
| `retex.safer` | `false` | User | Request safer mode for ReTeX and native LuaLaTeX to restrict file access and process creation from Lua. |
| `retex.extraArgs` | `[]` | User | Extra ReTeX arguments, one per item. Values are masked in the build command display. Avoid secrets in command lines. Omit input, output, protocol and watch options managed by the extension. |
| `retex.terminalArgs` | `["--help"]` | User | Arguments for Run Custom ReTeX Command, one per item. Supports ${rootFile}, ${rootDir}, ${workspaceFolder} and ${jobName}. Review the arguments before running the command. |

## Preview and Diagnostics

| Setting | Default | Scope | Description |
| --- | --- | --- | --- |
| `retex.previewAfterBuild` | `true` | Workspace or user | Open the PDF beside the editor after a successful manual build. |
| `retex.restorePreview` | `false` | Workspace or user | Restore the PDF preview on activation if the current project has a successful build. |
| `retex.bibWarnings` | `false` | Workspace or user | Show all BibTeX metadata warnings in the Problems panel. The build log always includes the full messages. |
| `retex.synctex` | `true` | Workspace or user | Generate SyncTeX data for navigation between the source and the PDF. |
| `retex.synctexExecutable` | `"synctex"` | User | Command name or path to the SyncTeX executable. |
| `retex.showWarnings` | `true` | Workspace or user | Show warnings in the Problems panel. |
| `retex.showHints` | `false` | Workspace or user | Show ReTeX hints in the Problems panel. |
| `retex.verbose` | `false` | Workspace or user | Show build passes, full diagnostics and tool messages in the Output panel. |

## Export and Print

| Setting | Default | Scope | Description |
| --- | --- | --- | --- |
| `retex.export.format` | `"html"` | Workspace or user | Default format for Export Using Default Format. Exporting leaves the PDF preview intact. Options: `html`, `md`, `docx`, `odt`, `pptx`, `odp`, `svg`, `dvi`, `pdf-ua`, `pdf-x4`, `pdf-x1a`, `pdf,pdf-x4`, `pdf,pdf-x1a`, `pdf`. |
| `retex.accessible` | `false` | Workspace or user | Use --accessible for tagging and accessibility checks in regular PDF builds. |
| `retex.export.outputIntent` | `""` | Workspace or user | PDF/X output intent such as FOGRA39, or a path to an ICC profile. |
| `retex.export.bleed` | `""` | Workspace or user | PDF/X bleed width, such as 3mm. |
| `retex.export.cropMarks` | `false` | Workspace or user | Print crop marks outside the PDF/X bleed area. |
| `retex.export.blackOverprint` | `true` | Workspace or user | Allow overprinting for small black text and thin lines in PDF/X. |
| `retex.export.htmlAssets` | `"inline"` | Workspace or user | Embed fonts and images in HTML or store them in a separate asset folder. Options: `inline`, `files`. |
| `retex.export.htmlSplit` | `"none"` | Workspace or user | Export HTML as one page or split it by chapter or section. Options: `none`, `chapter`, `section`. |
| `retex.export.htmlRasterAbove` | `""` | Workspace or user | Rasterize SVGs larger than this threshold in HTML. Use a size such as 500k or none. |
| `retex.export.overlays` | `"animations"` | Workspace or user | Export Beamer overlays as animations or separate slides. Options: `animations`, `slides`. |
| `retex.export.htmlReader` | `true` | Workspace or user | For single-page HTML, save a reader copy that fits wide figures and repairs equation, figure and table anchors using unique numbers in the .aux file. Keep the original HTML. |
| `retex.export.htmlArgs` | `[]` | Workspace or user | HTML arguments override matching export settings. Supports `--html-assets=files`, `--html-split=section` and `--html-raster-above=500k`. See the [ReTeX manual](https://severin-lemaignan.gitlab.io/retex/retex-manual-8.html#subsection.7.6). |

## Formatting with latexindent

| Setting | Default | Scope | Description |
| --- | --- | --- | --- |
| `retex.format.enabled` | `true` | Workspace or user | Enable document and selection formatting. Use editor.formatOnSave to format on save. |
| `retex.format.executable` | `"latexindent"` | User | Command name or absolute path to latexindent. |
| `retex.format.settings` | `"local"` | Workspace or user | Choose which YAML settings to load. Options: `local`, `user`, `defaults`. |
| `retex.format.yamlFiles` | `[]` | Workspace or user | YAML files to load in order in local mode. Paths are relative to the workspace folder and support ${fileDirname}. |
| `retex.format.yaml` | `""` | Workspace or user | Extra YAML for -y, such as defaultIndent: "  ". Overrides the indentation options. |
| `retex.format.indent` | `"yaml"` | Workspace or user | Choose the indentation source. By default, use YAML. Select editor to follow the current VS Code editor settings. Options: `yaml`, `editor`, `spaces`, `tab`. |
| `retex.format.indentSize` | `2` | Workspace or user | Number of spaces per indent in spaces mode. Minimum: 1. Maximum: 16. |
| `retex.format.modifyLineBreaks` | `false` | Workspace or user | Pass -m to let YAML rules change line breaks. |
| `retex.format.replacement` | `"off"` | Workspace or user | Choose a replacement mode. The options correspond to no replacements, -rv, -r and -rr. Options: `off`, `respectVerbatim`, `all`, `only`. |
| `retex.format.gcString` | `false` | Workspace or user | Use --GCString for Unicode table widths. Requires the Unicode::GCString Perl module. |
| `retex.format.extraArgs` | `[]` | User | Extra latexindent arguments, one per item. File overwrite, output redirection and check mode are not allowed. |
| `retex.format.timeoutMs` | `15000` | Workspace or user | Formatting timeout in milliseconds. Set to 0 for no limit. Minimum: 0. Maximum: 2147483647. |
| `retex.format.maxFileSizeKB` | `4096` | Workspace or user | Maximum file size for formatting in KiB. Set to 0 for no limit. Minimum: 0. |

## Writing

| Setting | Default | Scope | Description |
| --- | --- | --- | --- |
| `retex.completions` | `true` | Workspace or user | Suggest LaTeX commands, project macros and package names while typing. |
| `retex.mathPreview` | `true` | Workspace or user | Preview math and simple project macros locally on hover and show symbol glyphs in command suggestions. |

## Command Palette

| Command | ID |
| --- | --- |
| Build | `retex.build` |
| Stop Build or Watch | `retex.cancel` |
| Preview PDF | `retex.preview` |
| Go to PDF (SyncTeX) | `retex.sync` |
| Go to Section | `retex.outline` |
| Show Build Output | `retex.log` |
| Reveal PDF in File Manager | `retex.reveal` |
| Settings | `retex.settings` |
| Select Engine | `retex.engine` |
| Inspect Build | `retex.inspect` |
| Watch | `retex.watch` |
| Export… | `retex.export` |
| Export Using Default Format | `retex.exportDefault` |
| Tools and Packages | `retex.tools` |
| Format Document or Selection with latexindent | `retex.format` |
| Open latexindent Configuration | `retex.formatSettings` |
| Check Typesetting | `retex.check` |
| Profile Build | `retex.profile` |
| Explain Command at Cursor | `retex.explain` |
| Run Custom ReTeX Command… | `retex.terminal` |
| Cycle Engine | `retex.cycleEngine` |
| Export HTML | `retex.exportHtml` |
| HTML Presets | `retex.htmlTemplate` |
| Open HTML Export Guide | `retex.htmlDocs` |
| Check Installation | `retex.doctor` |
| Installation Guide | `retex.installGuide` |
| Select Executable | `retex.selectExecutable` |
| Revoke latexmkrc Trust for This Workspace | `retex.revokeTrust` |
