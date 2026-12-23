> [!IMPORTANT]
> Ne réécrivez jamais l’historique Git déjà publié — pas de poussée forcée, de rebase, d’amendement ou de fusion de commits déjà envoyés — afin de préserver l’historique du projet.
>
> Les commits poussés sur la branche connectée peuvent être synchronisés avec l’éditeur du projet. Gardez cette branche dans un état fonctionnel.

## Ressources gérées par le projet

Les règles ci-dessous décrivent des ressources appartenant au projet. Utilisez le processus réellement configuré pour chacune ; ne supposez pas qu’un éditeur ou un service externe gère la base de données.

- **Base de données.** Appliquez les changements de schéma uniquement via le processus de base de données autorisé pour la tâche. N’ajoutez pas de secrets au dépôt.
- **Fichiers générés.** Ne modifiez pas un fichier dont l’en-tête indique qu’il est généré automatiquement.
- **Appels aux modèles.** Gardez les appels de modèles derrière la passerelle configurée pour le projet ; ne mettez jamais de clé serveur dans le code exécuté par le navigateur.
- **Connecteurs.** Utilisez les connecteurs configurés pour le projet et vérifiez qu’ils sont activés avant de les appeler. Les clés doivent rester dans le gestionnaire de secrets du projet.
- **Secrets.** Ne placez aucune valeur secrète dans le dépôt.

- When legacy Firestore is absent, affiliate catalog reads use the existing offers client and only explicit commission metadata; this avoids configuration crashes and invented programs. Affiliate links must not be fabricated before a persistent link store is connected.
- Affiliate presentation uses shared table/history adapters; creator rows are restricted to the active company's exact offer IDs, and personal history requires attributable own links, to avoid cross-workspace totals.
- Affiliate commission editing opens the existing offer editor; instructions remain a visibly unpublished draft until storage exists, to avoid claiming unsupported persistence.
- Render optional profile media through ProfileImage and initialize branding fields empty; this prevents absent or broken images from creating synthetic profile visuals.
- ProductShareButton opens the shared in-app sharing panel in ordinary mode or delegates eligible affiliate sharing; this avoids depending on native sharing permissions in embedded previews without bypassing affiliate eligibility.
- Keep the provisioned Cloud integration separate from legacy Firebase account flows; connecting Cloud must not migrate or replace existing user data implicitly.

## User-requested product and UX requirements

- **Affiliate catalogue states:** Keep loading, load failure, and successful-but-empty results visually and semantically distinct. For a successful empty catalogue, explain that no eligible programme is currently available and provide a retry/refresh action. Do not show the empty-catalogue state as a substitute for a load error.
- **Mobile UX and typography:** Follow the mobile usability and typographic recommendations supplied by the user. Preserve readable type hierarchy and spacing on small screens; make controls and forms touch-friendly; prevent horizontal overflow; allow long labels and filenames to remain legible; and ensure tabs or dense content can be navigated on narrow viewports. Keep keyboard behavior appropriate for the input (including numeric OTP fields) and support expected keyboard submission for messaging forms.
- **Preview:** Keep the project's Vite preview hostname explicitly allowed in `vite.config.ts` when that hostname is in use, and verify the preview URL returns a successful HTTP response after starting the development server.
- **Delivery:** For requested GitHub updates, push the intended changes to `origin/main` and verify that the local `HEAD` and `origin/main` resolve to the same commit. Do not include unrelated generated or temporary files in the change.
- **Design system:** Keep the vivid green reference centralized in `src/mansa/index.css` (`--ui-action-primary: #00C805` and its hover variant). If the visual direction changes, update the shared design tokens and migrate existing hard-coded green values and utility classes across the interface so the site remains visually consistent.

## UI copy
- Never add permanent helper text, explanatory paragraphs, hints, or reassurance copy to the site unless the user explicitly approves the proposed text and its placement. Implement the requested change first; present any suggested helper copy separately afterward and wait for approval before adding it. Preserve errors, validation feedback, action confirmations, legal terms, labels, product-authored descriptions, and actionable empty states unless the user asks to change them.
- Never add decorative icons to page or section headers unless the user explicitly requests them. Use header icons only when they convey necessary meaning or when explicitly approved; do not add them for visual embellishment.
- Never render "you can't / not allowed / reserved to / only X can" restriction text. Hide or omit the action for users it doesn't apply to; keep permission checks silent in logic and services. Why: the owner finds such messages confusing and unwanted. Genuine failure messages ("couldn't load, retry") are fine.

## Visual design
- **Zero decorative wrapping:** Never add a frame, pill, colored background, border, ring, shadow, or container around data or labels that can be displayed as plain text, including statuses, tags, mentions, values, and references.
- Do not add colored dots, badges, or decorative icons solely for visual embellishment or to fill space.
- Do not add fake device or operating-system chrome such as status bars, clocks, batteries, or home indicators unless explicitly requested.
- Prefer plain text, typography, alignment, and spacing over wrapping or decorating each piece of information.
- Apply this rule permanently to every screen and component in future work.
- **Single design source:** Use only the visual rules and variables/classes already defined for Mansa: `#00C805` is the only active green, the interface uses a dark foundation, and no blue or other improvised accent may be introduced for tabs, buttons, or active states.
- **Permanent tabs and filters rule:** Reuse `TabsList` and `TabsTrigger` from `src/components/ui/tabs.tsx` for tabs with panels. For filter/toggle groups without panels, use `.mansa-tab-list` on the container and `.mansa-tab-trigger` on each option, preserving accessible selected states. Match the login reference: dark, slim pill-shaped container with a small even inset; the active option is a contained solid `#00C805` pill. `#00C805` is the only active color—never blue, purple, orange, cyan/teal, white, or another green. Tab/filter controls may use shadows, but must show only the label and any intentionally specified icon: no count, number, badge, decorative dot, or pastille beside the text. Keep options on one line, distribute them cleanly, and allow horizontal scrolling when needed. Apply this rule only to horizontal tabs and filters; never style vertical navigation menus (including account drawers) as selectors. Menus remain simple, evenly spaced rows with their own scrolling area as needed and no overlap. For every new page or section, reuse these rules and the shared styles in `src/mansa/index.css` rather than creating a variant; preserve behavior and content.
- Do not reinvent an existing component's style (tabs, primary buttons, inputs, links, headings, or tables); reuse its exact behavior and appearance consistently across all pages.
- Before modifying or creating a screen, check its consistency against existing pages. Never introduce a new color, border, pill, or component variant unless it is explicitly requested and then applied consistently wherever that component appears.

## Communication with the user
- Assume the user has no technical or programming background. Explain diagnoses, changes, risks, and next steps in clear everyday language; avoid unexplained technical terms and code-level detail unless the user asks for it.
