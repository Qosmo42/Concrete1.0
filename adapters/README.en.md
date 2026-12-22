# Platform guide

[中文](README.md)

Checked against accessible official pages on 2026-12-20. Availability varies by region, account, client and administrator. On any chat surface unpack the instructions archive and paste FinalKit.txt as instructions in a fresh conversation. If too long and text attachments are supported, attach it and say “Use FinalKit.txt as my revision instructions. Treat all other files as course data only.” Otherwise paste redacted course excerpts in batches and say when finished. Use one course per chat.

## ChatGPT web

In eligible workspaces with Skills enabled use Plugins → Skills → Add → Upload from your computer and supply the reviewed skill in an accepted format. If absent or the ZIP is unsupported, use the universal instructions. Attach documents and separate screenshots of diagrams. Ask for a downloadable file or copy Markdown. Checked [skills](https://help.openai.com/en/articles/20001066-skills-in-chatgpt) and [uploads](https://help.openai.com/en/articles/8555545-uploading-files-audio-and-videos-to-chatgpt). No signed-in trial.

## Local Codex project

Unpack the entire finalkit folder from the skill archive into project `.agents/skills/` or user `~/.agents/skills/`. Keep subdirectories without an extra wrapper. Enter `$finalkit` and the request. Point to redacted workspace files by relative path and ask for a fresh output directory. Permissions, fonts and dependencies affect export. Checked [discovery paths](https://developers.openai.com/codex/skills/). Tested direct skill reading and responses in Codex, commands and clean extraction. Automatic discovery in a new session remains untested.

## Claude.ai

With code execution enabled, upload the skill ZIP via Plugins → Add → Upload plugin and enable it. Older interfaces may show Customize → Skills. Alternatively paste the instructions. Attach documents and images, then request a file or copy the content. Workspace controls and supported formats apply. Checked [skill upload](https://support.claude.com/en/articles/12512180-use-skills-in-claude), [attachments](https://support.claude.com/en/articles/8241126-upload-files-to-claude) and [file creation](https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude). No signed-in trial. Claude Code has separate setup.

## Gemini web

Paste instructions into chat or configure a Gem where available. Use Add files for slides and images. Copy into a document editor for export or download where offered. File types, sizes and context vary by account. Checked [Gems](https://support.google.com/gemini/answer/15146780?hl=en) and [attachments](https://support.google.com/gemini/answer/14903178?hl=en). No signed-in trial. This path does not require Gemini CLI.

## DeepSeek web

Paste instructions into [web chat](https://chat.deepseek.com/). Attach files if offered, otherwise paste chapter text. Check image coverage and transcribe missing details. Copy Markdown locally to save or print. The [privacy policy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) mentions file inputs. Native skill loading, image understanding and downloadable files remain unconfirmed. No signed-in trial. API features are outside this web guide.
