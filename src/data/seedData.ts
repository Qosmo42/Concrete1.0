import type { Category, Post, SiteSettings, Tag } from '../types';

// Exact generated asset paths from Phase 1
export const EDITORIAL_IMAGES = {
  aiVideoHero: '/src/assets/images/hero_ai_video_1797763899036.jpg',
  aiPhoto: '/src/assets/images/thumb_ai_photo_1797763899341.jpg',
  templates: '/src/assets/images/thumb_templates_1797763900898.jpg',
  aiTools: '/src/assets/images/thumb_ai_tools_1797763900796.jpg',
  techTips: '/src/assets/images/thumb_tech_tips_1797763900886.jpg',
  creatorGear: '/src/assets/images/thumb_creator_gear_1797763903071.jpg',
} as const;

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'cat-ai-video-prompts',
    slug: 'ai-video-prompts',
    name: 'AI Video Prompts',
    description:
      'Production-tested camera directions, motion cues, and lighting formulas for modern AI video generators.',
    order: 1,
  },
  {
    id: 'cat-ai-photo-prompts',
    slug: 'ai-photo-prompts',
    name: 'AI Photo Prompts',
    description:
      'Editorial portrait prompts, studio product scenes, and natural lighting recipes for crisp AI photography.',
    order: 2,
  },
  {
    id: 'cat-templates',
    slug: 'templates',
    name: 'Templates',
    description:
      'Editable short-form reel layouts, thumbnail grids, LUT starter packs, and motion title kits for creators.',
    order: 3,
  },
  {
    id: 'cat-ai-tools',
    slug: 'ai-tools',
    name: 'AI Tools',
    description:
      'Practical reviews, workflow comparisons, and hands-on guides for video, audio, and design AI apps.',
    order: 4,
  },
  {
    id: 'cat-tech',
    slug: 'tech',
    name: 'Tech',
    description:
      'Smartphone camera tips, creator apps, indie mobile games, optimization tricks, and hardware guides.',
    order: 5,
  },
];

export const DEFAULT_TAGS: Tag[] = [
  { id: 'tag-cinematic', slug: 'cinematic', name: 'Cinematic' },
  { id: 'tag-portrait', slug: 'portrait', name: 'Portrait' },
  { id: 'tag-reels', slug: 'reels', name: 'Reels' },
  { id: 'tag-color-grading', slug: 'color-grading', name: 'Color Grading' },
  { id: 'tag-mobile-apps', slug: 'mobile-apps', name: 'Mobile Apps' },
  { id: 'tag-workflows', slug: 'workflows', name: 'Workflows' },
  { id: 'tag-lighting', slug: 'lighting', name: 'Lighting' },
  { id: 'tag-gaming', slug: 'gaming', name: 'Gaming' },
  { id: 'tag-audio', slug: 'audio', name: 'Audio' },
  { id: 'tag-shortcuts', slug: 'shortcuts', name: 'Shortcuts' },
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: 'Prem Editor',
  tagline: 'Prompts, templates, and practical tech for creators',
  description:
    'Explore copyable AI video prompts, AI photo prompts, creator templates, practical tech tips, apps, and downloadable resources on Prem Editor.',
  heroHeading: 'Practical AI prompts, templates, and tech guides built for daily creators.',
  heroSubheading:
    'Tested camera formulas, ready-to-copy photo prompts, clean editing templates, and straightforward reviews of apps and tools worth keeping.',
  contactEmail: 'hello@premeditor.com',
  navLinks: [
    { id: 'nav-home', label: 'Home', href: '/' },
    { id: 'nav-video', label: 'AI Video Prompts', href: '/category/ai-video-prompts' },
    { id: 'nav-photo', label: 'AI Photo Prompts', href: '/category/ai-photo-prompts' },
    { id: 'nav-templates', label: 'Templates', href: '/category/templates' },
    { id: 'nav-tools', label: 'AI Tools', href: '/category/ai-tools' },
    { id: 'nav-tech', label: 'Tech', href: '/category/tech' },
  ],
  footerLinks: [
    { id: 'foot-about', label: 'About', href: '/about' },
    { id: 'foot-contact', label: 'Contact', href: '/contact' },
    { id: 'foot-privacy', label: 'Privacy Policy', href: '/privacy-policy' },
    { id: 'foot-disclaimer', label: 'Disclaimer', href: '/disclaimer' },
  ],
  socialLinks: [
    { id: 'soc-yt', platform: 'YouTube', url: 'https://youtube.com' },
    { id: 'soc-ig', platform: 'Instagram', url: 'https://instagram.com' },
    { id: 'soc-x', platform: 'X', url: 'https://x.com' },
  ],
  updatedBy: 'system',
};

export const SAMPLE_POSTS: Post[] = [
  {
    id: 'post-cinematic-camera-video-prompts',
    slug: 'cinematic-camera-movement-ai-video-prompts',
    title: '12 Cinematic Camera Movement Prompts for Realistic AI Video',
    excerpt:
      'Dial in steady dolly pushes, handheld documentary tracking, and warm tungsten lighting using structured prompt formulas that hold subject consistency.',
    contentHtml: `
      <p>Most AI video clips feel synthetic for one simple reason: they describe what is in the frame without telling the camera how to move. Adding a single physical lens cue—such as focal length, rig stability, and shutter rhythm—immediately gives generated footage grounded weight.</p>
      <h2>How to Structure a Reliable Video Prompt</h2>
      <p>Keep every generation prompt under four clear clauses. Lead with the camera move, lock the subject action second, anchor the lighting temperature third, and finish with texture and pacing constraints.</p>
      <ul>
        <li><strong>Camera &amp; Rig:</strong> Slow dolly-in on 35mm prime, locked tripod pan, or subtle shoulder-mounted drift.</li>
        <li><strong>Subject Action:</strong> One continuous physical gesture per 5-second clip avoids morphing artifacts.</li>
        <li><strong>Light Direction:</strong> Name one key source (sodium streetlamp, soft window spill, amber tungsten desk lamp).</li>
        <li><strong>Finish:</strong> Subtle film grain, natural skin tones, muted highlights, no sudden cuts.</li>
      </ul>
      <blockquote>Treat a prompt like a shot list handed to a cinematographer: specify the lens, movement speed, and light before adding adjectives.</blockquote>
      <h2>Using the Copyable Blocks Below</h2>
      <p>Each prompt below is ready to copy directly into your preferred text-to-video workspace. Swap only the bracketed subject or location while keeping the camera cadence intact for repeatable results across a sequence.</p>
      <h3>Export Settings That Preserve Motion</h3>
      <p>When bringing generated 5-second shots into your timeline, avoid stacking heavy sharpening plugins. Instead, match frame rates at 24fps, apply subtle exposure balancing between cuts, and layer light room-tone audio so transitions feel intentional.</p>
    `,
    categoryId: 'cat-ai-video-prompts',
    categorySlug: 'ai-video-prompts',
    categoryName: 'AI Video Prompts',
    tags: ['cinematic', 'lighting', 'workflows'],
    featuredImage: EDITORIAL_IMAGES.aiVideoHero,
    featuredVideoUrl: '',
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: true,
    showInRecent: true,
    views: 4820,
    readTimeMinutes: 6,
    seoTitle: '12 Cinematic Camera Movement AI Video Prompts | Prem Editor',
    seoDescription:
      'Copyable AI video prompts focused on real camera movement, 35mm lensing, and tungsten lighting for consistent cinematic clips.',
    promptBlocks: [
      {
        id: 'pb-vid-1',
        label: 'Slow Dolly-In Studio Scene',
        model: 'Text-to-Video (Universal)',
        prompt:
          'Slow motorized dolly-in toward a filmmaker adjusting a matte black cinema lens on a dark walnut desk, warm amber tungsten key light from frame left, soft haze catching light beams, shallow depth of field at 35mm f/2.0, natural subtle film grain, steady 24fps cadence, realistic motion blur, no camera shake.',
        negativePrompt: 'morphing hands, flickering exposure, oversaturated neon, warped lens barrel, sudden zoom',
      },
      {
        id: 'pb-vid-2',
        label: 'Rainy Street Tracking Shot',
        model: 'Text-to-Video (Universal)',
        prompt:
          'Eye-level gimbal tracking shot following a commuter holding a clear umbrella across a wet city crosswalk at dusk, reflections of warm storefront lamps rippling on dark asphalt, overcast blue twilight sky, smooth parallel camera glide, Leica 50mm look, natural street pace, restrained color contrast.',
        negativePrompt: 'jittery frame pacing, extra limbs, cartoon textures, blown highlights, text overlays',
      },
      {
        id: 'pb-vid-3',
        label: 'Product Orbit Macro Reveal',
        model: 'Text-to-Video (Universal)',
        prompt:
          'Smooth 30-degree arc orbit around a brushed aluminum wristwatch resting on dark slate stone, single directional softbox sweeping subtle highlights across the bezel, crisp micro-condensation droplets, 85mm macro lens, controlled commercial motion, steady exposure throughout.',
        negativePrompt: 'warped clock hands, melting metal, plastic gloss, erratic rotation speed',
      },
    ],
    resources: [
      {
        id: 'res-vid-1',
        label: 'Camera Movement Cheat Sheet (PDF)',
        url: '/about',
        fileType: 'PDF',
        sizeLabel: '1.8 MB',
      },
      {
        id: 'res-vid-2',
        label: '24fps Timeline Starter Guide',
        url: '/category/templates',
        fileType: 'Guide',
        sizeLabel: 'Web',
      },
    ],
    publishedAt: '2026-12-18',
  },
  {
    id: 'post-editorial-studio-photo-prompts',
    slug: 'editorial-studio-lighting-ai-photo-prompts',
    title: 'Editorial Studio Lighting Recipes for Crisp AI Portraits & Products',
    excerpt:
      'Replace over-processed synthetic looks with natural window shadows, medium-format optics, and believable surface texture across portrait and still-life shots.',
    contentHtml: `
      <p>Clean AI photography rarely comes from stacking quality buzzwords. What separates a believable magazine frame from a waxy render is optical imperfection: soft directional shadow falloff, honest skin texture, and balanced color temperature.</p>
      <h2>Why Medium-Format Cues Work So Well</h2>
      <p>Referencing medium-format framing, overcast daylight, and simple backdrop materials nudges image generators toward softer dynamic range and realistic tonal transitions.</p>
      <ul>
        <li>Describe the light modifier (diffuser frame, window blind, bounce board) instead of saying "epic lighting."</li>
        <li>Anchor subjects on tactile materials like limestone, linen, oak, or matte plaster.</li>
        <li>Keep focal length and distance physically consistent with your subject.</li>
      </ul>
      <h2>Testing Variations Efficiently</h2>
      <p>Change one lighting variable at a time—swap morning window light for late-afternoon raking light—while holding your lens and composition locked. That makes it easy to build a cohesive set of images for thumbnails, carousels, or product pages.</p>
    `,
    categoryId: 'cat-ai-photo-prompts',
    categorySlug: 'ai-photo-prompts',
    categoryName: 'AI Photo Prompts',
    tags: ['portrait', 'lighting', 'cinematic'],
    featuredImage: EDITORIAL_IMAGES.aiPhoto,
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: true,
    showInRecent: true,
    views: 3940,
    readTimeMinutes: 5,
    seoTitle: 'Editorial Studio Lighting AI Photo Prompts | Prem Editor',
    seoDescription:
      'Natural studio lighting prompts for realistic AI portraits and product photography using medium-format camera aesthetics.',
    promptBlocks: [
      {
        id: 'pb-photo-1',
        label: 'Window-Lit Still Life Composition',
        model: 'Image Generation (Universal)',
        prompt:
          'Editorial studio photograph of a classic medium-format film camera beside a clear glass prism on a pale travertine slab, soft directional north-facing window light, wooden diffuser frame resting against raw concrete wall, crisp natural shadow edges, muted neutral palette, 80mm f/4 sharpness, realistic dust specks and grain.',
        negativePrompt: 'plastic textures, glowing edges, heavy HDR, artificial lens flare, watermark',
      },
      {
        id: 'pb-photo-2',
        label: 'Natural Magazine Portrait',
        model: 'Image Generation (Universal)',
        prompt:
          'Three-quarter documentary portrait of a young creative director wearing a charcoal linen overshirt standing near a tall studio window, calm expression, natural skin pores and stray hair detail, gentle shadow side, off-white plaster backdrop, 85mm f/2.8, subtle Kodak Portra inspired color restraint.',
        negativePrompt: 'airbrushed skin, doll eyes, oversaturated lips, glossy wax sheen, distorted ears',
      },
    ],
    resources: [
      {
        id: 'res-photo-1',
        label: 'Lighting Modifier Reference Notes',
        url: '/category/ai-photo-prompts',
        fileType: 'Notes',
        sizeLabel: '920 KB',
      },
    ],
    publishedAt: '2026-12-16',
  },
  {
    id: 'post-minimal-reel-templates',
    slug: 'clean-vertical-reel-and-thumbnail-templates',
    title: 'Clean Vertical Reel Grids & Thumbnail Templates for Faster Publishing',
    excerpt:
      'Reusable spacing frameworks, typography scales, and color swatch pairings that keep short-form videos and blog thumbnails cohesive without visual clutter.',
    contentHtml: `
      <p>Publishing every week gets exhausting when you reinvent typography, margins, and color choices for every thumbnail. A modest grid system removes decision fatigue and makes your channel immediately recognizable in crowded feeds.</p>
      <h2>The 3-Zone Thumbnail Rule</h2>
      <p>High-retention thumbnails and cover slides rely on immediate contrast and breathing room rather than stacked stickers.</p>
      <ol>
        <li><strong>Focal Visual (55%):</strong> One crisp subject cropped tightly with uncluttered background space.</li>
        <li><strong>Headline Strip (3–5 words max):</strong> High-contrast sans display weight aligned strictly to a consistent margin.</li>
        <li><strong>Quiet Accent Anchor:</strong> One color swatch repeated across your series so viewers spot new uploads instantly.</li>
      </ol>
      <h2>Using This Starter System</h2>
      <p>Start with the swatch card combinations below inside your preferred design or mobile editing app. Duplicate one master file per content category so updates propagate cleanly across reels, carousels, and blog covers.</p>
    `,
    categoryId: 'cat-templates',
    categorySlug: 'templates',
    categoryName: 'Templates',
    tags: ['reels', 'shortcuts', 'workflows'],
    featuredImage: EDITORIAL_IMAGES.templates,
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: true,
    showInRecent: true,
    views: 3180,
    readTimeMinutes: 4,
    seoTitle: 'Vertical Reel & Thumbnail Grid Templates | Prem Editor',
    seoDescription:
      'Downloadable grid frameworks, margin guides, and color pairings to speed up short-form reels and thumbnail design.',
    promptBlocks: [
      {
        id: 'pb-tpl-1',
        label: 'Flat-Lay Color Palette Concept Prompt',
        model: 'Image Generation (Moodboard)',
        prompt:
          'Overhead flat-lay studio photograph of minimalist editorial layout sketches on matte ivory paper alongside nine muted paint swatch cards in sage, slate blue, charcoal, warm ochre, and clay, brushed aluminum stylus beside a dark tablet, soft morning window illumination, sharp geometric symmetry.',
      },
    ],
    resources: [
      {
        id: 'res-tpl-1',
        label: '16:9 Blog Thumbnail Safe-Area Spec',
        url: '/category/templates',
        fileType: 'Spec',
        sizeLabel: '420 KB',
      },
      {
        id: 'res-tpl-2',
        label: '9:16 Reels Caption Margin Guide',
        url: '/category/templates',
        fileType: 'Guide',
        sizeLabel: '680 KB',
      },
    ],
    publishedAt: '2026-12-14',
  },
  {
    id: 'post-creator-ai-tools-stack',
    slug: 'lean-ai-tools-stack-for-solo-editors',
    title: 'A Lean AI Tools Stack for Solo Video Editors and Writers in 2026',
    excerpt:
      'Cut subscription bloat down to five practical tools covering rough-cut transcription, voice cleanup, prompt organization, thumbnail prep, and publishing.',
    contentHtml: `
      <p>It is easy to collect a dozen monthly AI subscriptions and spend more time exporting files between tabs than finishing edits. The strongest solo workflow stays intentionally small and assigns one clear job to each app.</p>
      <h2>The Five Core Slots</h2>
      <ul>
        <li><strong>Rough Cut &amp; Transcripts:</strong> Edit talking-head timelines by trimming text transcripts first before polishing B-roll.</li>
        <li><strong>Voice Cleanup:</strong> Use subtle room-reverb reduction (never 100% dry) so dialogue stays natural on phone speakers.</li>
        <li><strong>Prompt Library:</strong> Store tested camera and lighting formulas alongside sample reference outputs in searchable notes.</li>
        <li><strong>Still Asset Prep:</strong> Generate clean backdrop extensions or moodboards to speed up thumbnail framing.</li>
        <li><strong>Checklist &amp; Scheduling:</strong> Batch metadata, captions, and SEO descriptions once a week instead of at upload time.</li>
      </ul>
      <h2>How to Evaluate Any New App</h2>
      <p>Before paying for a new tool, time one real project task with it and without it. Keep it only if it saves at least 20 minutes per publish cycle without degrading audio or visual clarity.</p>
    `,
    categoryId: 'cat-ai-tools',
    categorySlug: 'ai-tools',
    categoryName: 'AI Tools',
    tags: ['workflows', 'audio', 'shortcuts'],
    featuredImage: EDITORIAL_IMAGES.aiTools,
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: false,
    showInRecent: true,
    views: 2890,
    readTimeMinutes: 5,
    promptBlocks: [
      {
        id: 'pb-tools-1',
        label: 'Video Script Tightening Prompt',
        model: 'LLM / Writing Assistant',
        prompt:
          'Rewrite this rough video intro to fit cleanly inside 18 seconds spoken aloud. Open directly with the viewer problem, cut filler greetings, keep sentences under 14 words, and preserve a calm, practical tone.',
      },
    ],
    resources: [
      {
        id: 'res-tools-1',
        label: 'Weekly Creator Audit Checklist',
        url: '/category/ai-tools',
        fileType: 'Checklist',
        sizeLabel: '310 KB',
      },
    ],
    publishedAt: '2026-12-12',
  },
  {
    id: 'post-smartphone-stabilizer-tips',
    slug: 'sharp-smartphone-video-settings-and-rig-tips',
    title: 'Sharp Smartphone Video Settings: Frame Rates, Exposure Lock & Pocket Rigs',
    excerpt:
      'Get clean, stable footage straight out of your phone camera with five quick menu adjustments and a compact aluminum grip setup.',
    contentHtml: `
      <p>Modern phones capture remarkably capable video, yet most handheld clips suffer from jittery auto-exposure shifts and robotic digital sharpening. Locking two settings before you press record makes a dramatic difference.</p>
      <h2>Essential Camera Menu Defaults</h2>
      <ul>
        <li><strong>Match Frame Rate:</strong> Shoot 4K 24fps or 30fps for talking-head and b-roll; switch to 60fps only for intentional slow motion.</li>
        <li><strong>Lock Exposure &amp; Focus:</strong> Press and hold on your subject until AE/AF lock appears so sky clouds do not pump brightness mid-sentence.</li>
        <li><strong>Turn Off Auto FPS Switching:</strong> Prevent the phone from silently dropping to low frame rates in dim indoor rooms.</li>
        <li><strong>Keep Lenses Spotless:</strong> A quick microfiber wipe removes hazy halation around bright desk lamps.</li>
      </ul>
      <h2>Stabilization Without Carrying a Heavy Gimbal</h2>
      <p>A compact metal tabletop tripod paired with a firm phone clamp doubles as a short extension handle. Holding your elbows tucked against your torso while stepping heel-to-toe eliminates most vertical bounce.</p>
    `,
    categoryId: 'cat-tech',
    categorySlug: 'tech',
    categoryName: 'Tech',
    tags: ['mobile-apps', 'lighting', 'cinematic'],
    featuredImage: EDITORIAL_IMAGES.techTips,
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: false,
    showInRecent: true,
    views: 2640,
    readTimeMinutes: 4,
    promptBlocks: [],
    resources: [
      {
        id: 'res-tech-1',
        label: 'Mobile Camera Pre-Shoot Card',
        url: '/category/tech',
        fileType: 'Card',
        sizeLabel: '240 KB',
      },
    ],
    publishedAt: '2026-12-10',
  },
  {
    id: 'post-desk-audio-color-setup',
    slug: 'budget-desk-audio-and-color-grading-controls',
    title: 'Upgrade Audio & Color Grading Speed With a Compact Creator Desk Setup',
    excerpt:
      'Why a dynamic USB microphone, tactile rotary dial, and balanced room tone cut editing friction more than upgrading your display.',
    contentHtml: `
      <p>Viewers forgive imperfect camera sharpness long before they forgive echoey room audio. Moving a dynamic microphone six inches from your mouth solves half of the noise issues caused by ceiling fans and street traffic.</p>
      <h2>Dialing In Natural Voice Recordings</h2>
      <p>Aim for input peaks hovering between -12 dB and -6 dB. Leave generous headroom so loud laughs never clip, and apply a gentle high-pass filter around 80 Hz during post-processing to remove desk rumble.</p>
      <h2>Physical Controls for Faster Color Passes</h2>
      <p>A single weighted rotary knob mapped to timeline scrubbing and exposure wheels keeps your eyes on the scope monitor instead of chasing tiny sliders with a mouse.</p>
    `,
    categoryId: 'cat-tech',
    categorySlug: 'tech',
    categoryName: 'Tech',
    tags: ['audio', 'color-grading', 'shortcuts'],
    featuredImage: EDITORIAL_IMAGES.creatorGear,
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: false,
    showInRecent: true,
    views: 2310,
    readTimeMinutes: 5,
    promptBlocks: [],
    resources: [],
    publishedAt: '2026-12-08',
  },
  {
    id: 'post-ambient-loop-video-prompts',
    slug: 'seamless-ambient-loop-prompts-for-backgrounds',
    title: 'Seamless Ambient Loop Prompts for Study Streams & Reel Backdrops',
    excerpt:
      'Calm architectural interiors, rain on glass, and soft morning shadows built to loop gracefully behind voiceovers and lo-fi audio.',
    contentHtml: `
      <p>Background visuals for podcasts, tutorials, and study playlists work best when motion stays subtle and cyclical. Avoid dramatic camera sweeps and lock the lens on a static tripod.</p>
      <h2>Key Loop Constraints</h2>
      <p>Anchor every frame element except one natural motion source—such as drifting steam, light rain streaks, or swaying tree shadows—so your cross-dissolve loop seam stays invisible.</p>
    `,
    categoryId: 'cat-ai-video-prompts',
    categorySlug: 'ai-video-prompts',
    categoryName: 'AI Video Prompts',
    tags: ['cinematic', 'lighting'],
    featuredImage: '',
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: false,
    showInRecent: true,
    views: 1980,
    readTimeMinutes: 3,
    promptBlocks: [
      {
        id: 'pb-loop-1',
        label: 'Static Rainy Window Desk Loop',
        model: 'Text-to-Video (Universal)',
        prompt:
          'Locked static tripod shot of a warm oak study desk beside a rain-streaked window overlooking misty twilight rooftops, gentle steam drifting slowly from a ceramic mug, soft warm desk lamp glow, subtle ambient rain motion, calm atmospheric pacing.',
        negativePrompt: 'camera panning, zoom, flickering bulb, sudden movement, people walking by',
      },
    ],
    resources: [],
    publishedAt: '2026-12-06',
  },
  {
    id: 'post-minimalist-product-photo-prompts',
    slug: 'minimalist-ecommerce-product-photo-prompts',
    title: 'Minimalist Product Photography Prompts for Clean Storefront Cards',
    excerpt:
      'Generate consistent studio surfaces, soft overcast highlights, and crisp contact shadows for gadgets, skincare bottles, and desk accessories.',
    contentHtml: `
      <p>Storefront grids look immediately more trustworthy when every product rests on matching material tones and consistent shadow direction. Use one master surface description and rotate only the hero object.</p>
      <h2>Keeping Shadows Believable</h2>
      <p>Explicitly request soft grounded contact shadows beneath the product base. Without that cue, generated objects often appear to float slightly above the stone or linen backdrop.</p>
    `,
    categoryId: 'cat-ai-photo-prompts',
    categorySlug: 'ai-photo-prompts',
    categoryName: 'AI Photo Prompts',
    tags: ['lighting', 'workflows'],
    featuredImage: '',
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: false,
    showInRecent: false,
    views: 1740,
    readTimeMinutes: 4,
    promptBlocks: [
      {
        id: 'pb-prod-1',
        label: 'Neutral Stone Pedestal Shot',
        model: 'Image Generation (Universal)',
        prompt:
          'Minimalist commercial product photo of a matte black anodized aluminum wireless speaker centered on a smooth light gray concrete plinth, diffused side daylight creating a clean soft shadow across the surface, crisp edges, uncluttered neutral background, 70mm f/5.6 focus.',
      },
    ],
    resources: [],
    publishedAt: '2026-12-04',
  },
  {
    id: 'post-neutral-lut-grading-guide',
    slug: 'subtle-film-lut-templates-and-grading-guide',
    title: 'Subtle Film-Inspired Color Grading Templates Without Overcooked Orange-Teal',
    excerpt:
      'Balanced contrast curves, gentle highlight roll-off, and skin-safe saturation targets for mobile and desktop timelines.',
    contentHtml: `
      <p>Aggressive LUTs crush shadow detail and push skin tones unnatural orange. The cleanest grading workflow applies primary exposure correction first and holds creative tone mapping below 40% opacity.</p>
      <h2>Three-Step Baseline Grade</h2>
      <ol>
        <li>Balance white point and midtone exposure on neutral gray surfaces.</li>
        <li>Soften the upper highlight curve slightly so bright windows roll off gradually.</li>
        <li>Nudge shadows subtly cooler only when ambient light supports it.</li>
      </ol>
    `,
    categoryId: 'cat-templates',
    categorySlug: 'templates',
    categoryName: 'Templates',
    tags: ['color-grading', 'reels'],
    featuredImage: '',
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: false,
    showInRecent: false,
    views: 1520,
    readTimeMinutes: 4,
    promptBlocks: [],
    resources: [
      {
        id: 'res-lut-1',
        label: 'Color Node Order Reference',
        url: '/category/templates',
        fileType: 'Guide',
        sizeLabel: '510 KB',
      },
    ],
    publishedAt: '2026-12-02',
  },
  {
    id: 'post-lightweight-mobile-games-apps',
    slug: 'best-offline-mobile-apps-and-indie-games-for-travel',
    title: 'Best Lightweight Offline Apps & Indie Mobile Games for Creators on the Go',
    excerpt:
      'Zero-clutter note utilities, offline photo editors, and calm tactical indie games that respect battery life during long commutes.',
    contentHtml: `
      <p>Flights and train rides are ideal moments to sketch storyboards, sort camera rolls, or unwind without hunting for cell signal. Every app below runs smoothly offline with minimal background drain.</p>
      <h2>Top Productivity Picks</h2>
      <ul>
        <li><strong>Plain-Text Storyboard Notes:</strong> Syncs instantly when back online and loads instantaneously with zero modal popups.</li>
        <li><strong>Offline Audio Scratchpad:</strong> Records quick voice memos for hook ideas with reliable gain control.</li>
        <li><strong>Batch Image Resizer:</strong> Exports crisp WebP and JPEG thumbnails locally before uploading to your CMS.</li>
      </ul>
      <h2>Offline Indie Games Worth Keeping</h2>
      <p>Turn-based puzzle adventures and minimalist city builders offer satisfying 10-minute sessions without aggressive timer prompts or constant ads.</p>
    `,
    categoryId: 'cat-tech',
    categorySlug: 'tech',
    categoryName: 'Tech',
    tags: ['mobile-apps', 'gaming'],
    featuredImage: '',
    authorName: 'Prem Editor Team',
    authorUid: 'seed-author',
    status: 'published',
    isFeatured: false,
    showInRecent: false,
    views: 1390,
    readTimeMinutes: 4,
    promptBlocks: [],
    resources: [],
    publishedAt: '2026-11-30',
  },
];
