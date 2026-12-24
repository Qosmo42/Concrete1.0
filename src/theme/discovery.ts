import { isVerifiedStamp, verifiedClasses } from "./currentBuild";

/**
 * Semantic role registry. Decky resolves class names from the running Steam
 * client; legacy prefixes and exact-build verified tokens cover flattened variables.
 *
 * Rules with generic names (e.g. Container) require a matching module signature.
 * Unknown roles are intentionally left untouched.
 */
export type ClassModule = Record<string, string>;
export interface Registry {
  classMap?: ClassModule[];
  classModuleMap?: Map<unknown, ClassModule>;
  createVarMapping?: (filter: (value: unknown) => boolean) => Map<unknown, ClassModule>;
  createModuleMapping?: (filter: (value: unknown) => boolean) => Map<unknown, ClassModule>;
  [key: string]: unknown;
}
interface RoleSpec {
  exports?: string[];
  anchors?: string[];
  keys: string[];
  legacy?: string[];
  semantic?: string[];
}

export const ROLES = {
  root: {
    exports: ["gamepadUIClasses"],
    anchors: ["BasicUiRoot"],
    keys: ["BasicUiRoot"],
    legacy: ["gamepadui_BasicUiRoot", "gamepadui_BasicHome"],
    semantic: ["[data-gamepad-ui-root]"],
  },
  content: {
    exports: ["gamepadUIClasses"],
    anchors: ["BasicUiRoot", "Content"],
    keys: ["Content"],
  },
  header: {
    anchors: ["DashboardBar", "HeaderItem", "CurrentUserAvatar", "Clock"],
    keys: ["DashboardBar", "Header"],
    semantic: ["#header.GamepadMode"],
    legacy: ["gamepadui_Header", "gamepadheader_Header", "header_Header"],
  },
  headerBrowser: { keys: ["BrowserAddressBar"], anchors: ["DashboardBar", "HeaderItem"] },
  // Flattened classes in Steam's main Gamepad route transition component.
  // No broadly named legacy keys: unknown clients must keep native navigation.
  artRouteHost: { keys: [] },
  artRouteWrapper: { keys: [] },
  artRouteEnterStart: { keys: [] },
  artRouteEnterEnd: { keys: [] },
  artRouteExitStart: { keys: [] },
  artRouteExitEnd: { keys: [] },
  footer: {
    exports: ["footerClasses"],
    anchors: ["BasicFooter", "FooterLegend"],
    keys: ["BasicFooter"],
    legacy: ["gamepadui_BasicFooter", "footer_BasicFooter"],
  },
  homeRoot: {
    anchors: ["RecentGamesContainer", "RecentGamesInnerContainer", "RecentGamesBackground"],
    keys: ["Home", "HomeContainer"],
    legacy: ["gamepadhome_Home", "gamepadhome_Content"],
  },
  homeScroll: {
    anchors: ["TabbedContent", "ScrollArea"],
    keys: ["ScrollArea"],
    legacy: ["gamepadhome_ScrollArea"],
  },
  homeRecentHost: {
    anchors: ["TabbedContent", "RecentGamesContainer"],
    keys: ["RecentGamesContainer"],
  },
  nativeCarousel: {
    anchors: ["BasicGameCarousel", "BasicGameCarouselItem", "CarouselGameLabel"],
    keys: ["BasicGameCarousel"],
  },
  nativeCard: {
    anchors: ["BasicGameCarousel", "BasicGameCarouselItem", "CarouselGameLabel"],
    keys: ["BasicGameCarouselItem", "BasicGameCarouselItemMediaContainer"],
  },
  recent: {
    anchors: ["RecentGamesContainer", "RecentGamesInnerContainer", "RecentGamesBackground"],
    keys: ["RecentGames", "RecentGamesContainer", "RecentGamesInnerContainer"],
    legacy: [
      "gamepadhome_RecentGames",
      "gamepadhome_RecentGamesContainer",
      "gamepadhome_RecentGamesInnerContainer",
      "gamepadhomerecentgames_RecentGamesInnerContainer",
      "gamepadhomerecentgames_RecentGamesHeader",
    ],
  },
  homeHero: {
    anchors: ["RecentGamesContainer", "RecentGamesInnerContainer", "RecentGamesBackground"],
    keys: ["Background", "RecentGamesBackground", "FeaturedGame"],
    legacy: [
      "gamepadhome_RecentGamesBackground",
      "gamepadhome_RecentGamesBackgroundImage",
      "gamepadhome_FeaturedGame",
      "gamepadhomerecentgames_RecentGamesBackgroundContainer",
    ],
  },
  // Image animation/paint roles, verified exact build only.
  homeHeroImage: { keys: [] },
  homeHeroOutgoing: { keys: [] },
  homeHeroPreload: { keys: [] },
  friends: {
    anchors: ["FriendsOnline", "FriendsPlaying"],
    keys: ["FriendsOnline", "FriendsOnlineContainer", "FriendsPlaying"],
    legacy: [
      "gamepadhome_FriendsOnline",
      "gamepadhome_FriendsPlaying",
      "gamepadhome_FriendsContainer",
    ],
  },
  activity: {
    anchors: ["FriendsActivity", "FriendsActivityContainer"],
    keys: ["FriendsActivity", "FriendsActivityContainer"],
    legacy: ["gamepadhome_FriendsActivity", "gamepadhome_Activity"],
  },
  news: {
    anchors: ["WhatsNew", "WhatsNewContainer"],
    keys: ["WhatsNew", "WhatsNewContainer"],
    legacy: [
      "gamepadhome_WhatsNew",
      "gamepadhome_WhatsNewContainer",
      "gamepadhome_EventsContainer",
    ],
  },
  recommended: {
    anchors: ["RecommendedGames", "RecommendedGamesContainer"],
    keys: ["RecommendedGames", "RecommendedGamesContainer"],
    legacy: ["gamepadhome_RecommendedGames", "gamepadhome_Recommendations"],
  },
  detailScroll: { exports: ["appDetailsClasses"], keys: ["ScrollContainer"] },
  detailInner: { exports: ["appDetailsClasses"], keys: ["InnerContainer"] },
  detailHeader: { exports: ["appDetailsClasses"], keys: ["Header"] },
  detailOverview: { exports: ["appDetailsClasses"], keys: ["AppDetailsOverviewPanel"] },
  detailTopCapsule: {
    exports: ["appDetailsHeaderClasses"],
    anchors: ["TopCapsule", "TitleLogo", "HeaderBackgroundImage"],
    keys: ["TopCapsule"],
  },
  detailArt: {
    exports: ["appDetailsHeaderClasses"],
    anchors: ["TopCapsule", "TitleLogo", "HeaderBackgroundImage"],
    keys: ["HeaderBackgroundImage"],
  },
  detailArtImage: { exports: ["appDetailsHeaderClasses"], keys: ["ImgContainer"] },
  detailHeroImage: { keys: [] },
  detailHeroReflection: { keys: [] },
  detailTitle: {
    exports: ["appDetailsHeaderClasses"],
    keys: ["TitleImageContainer", "TitleSection"],
  },
  detailTopScrim: { exports: ["appDetailsHeaderClasses"], keys: ["TopGradient"] },
  detailLogoRegion: { exports: ["appDetailsHeaderClasses"], keys: ["BoxSizerValidRegion"] },
  detailPlaySection: { exports: ["basicAppDetailsSectionStylerClasses"], keys: ["PlaySection"] },
  detailActionRow: { exports: ["basicAppDetailsSectionStylerClasses"], keys: ["ActionRow"] },
  detailButtons: { exports: ["basicAppDetailsSectionStylerClasses"], keys: ["AppButtons"] },
  detailActionButton: {
    exports: ["basicAppDetailsSectionStylerClasses"],
    keys: ["AppActionButton"],
  },
  detailBody: { exports: ["basicAppDetailsSectionStylerClasses"], keys: ["AppDetailsContainer"] },
  detailCloud: { exports: ["playSectionClasses"], keys: ["CloudStatusContainer"] },
  detailRoot: {
    exports: ["basicAppDetailsSectionStylerClasses"],
    anchors: ["GameInfoQuickLinks", "AppDetailsRoot"],
    keys: ["AppDetailsRoot"],
    legacy: [
      "gamepadappdetails_Container",
      "gamepadappdetails_InnerContainer",
      "appdetails_Container",
      "appdetails_ScrollContainer",
    ],
  },
  detailHero: {
    exports: ["appDetailsHeaderClasses"],
    anchors: ["TopCapsule", "TitleLogo"],
    keys: ["HeaderBackgroundImage", "TopCapsule", "ImgContainer"],
    legacy: [
      "appdetailsheader_HeaderBackgroundImage",
      "appdetailsheader_TopCapsule",
      "sharedappdetailsheader_HeaderBackgroundImage",
      "sharedappdetailsheader_TopCapsule",
    ],
  },
  detailGradient: {
    exports: ["appDetailsHeaderClasses"],
    anchors: ["TopCapsule", "TitleLogo"],
    keys: ["TopGradient", "ImgBlurBackdrop"],
    legacy: [
      "appdetailsheader_TopGradient",
      "sharedappdetailsheader_TopGradient",
      "sharedappdetailsheader_ImgBlurBackdrop",
    ],
  },
  detailPlaybar: {
    exports: ["playSectionClasses"],
    anchors: ["PlayBar", "ControllerConfigButton"],
    keys: ["PlayBar", "InnerContainer"],
    legacy: ["appdetailsplaysection_PlayBar", "appdetailsplaysection_InnerContainer"],
  },
  play: {
    exports: ["appActionButtonClasses"],
    anchors: ["PlayButtonContainer", "PlayButton"],
    keys: ["PlayButton"],
    legacy: ["appactionbutton_PlayButton"],
  },
  playGroup: { exports: ["appActionButtonClasses"], keys: ["PlayButtonContainer"] },
  playGreen: { exports: ["appActionButtonClasses"], keys: ["Green"] },
  playDisabled: { exports: ["appActionButtonClasses"], keys: ["Disabled"] },
  playStop: {
    exports: ["appActionButtonClasses"],
    keys: ["ShutdownAppButton", "ForceShutdownButton"],
  },
  playAction: { exports: ["appActionButtonClasses"], keys: ["ButtonChild"] },
  playSplit: { exports: ["appActionButtonClasses"], keys: ["StreamingSelector"] },
  detailActions: {
    exports: ["playSectionClasses"],
    anchors: ["PlayBar", "ControllerConfigButton"],
    keys: ["GameInfoButton", "MenuButton", "ControllerConfigButton", "FavoriteButton"],
    legacy: [
      "appdetailsplaysection_MenuButton",
      "appdetailsplaysection_ControllerConfigButton",
      "appdetailsplaysection_GameInfoButton",
    ],
  },
  detailContent: {
    exports: ["basicAppDetailsSectionStylerClasses"],
    anchors: ["GameInfoQuickLinks", "AppDetailsRoot"],
    keys: ["GameInfoContainer", "GameInfoQuickLinks", "AppDetailsContent", "AppDetailSectionList"],
    legacy: [
      "basicappdetailssectionstyler_GameInfoContainer",
      "basicappdetailssectionstyler_AppDetailsContent",
      "appdetailssection_AppDetailsSection",
      "appdetailsoverview_BackdropGlass",
    ],
  },
  detailStats: {
    exports: ["playSectionClasses"],
    anchors: ["PlayBar", "ControllerConfigButton"],
    keys: ["StatusAndStats", "GameStatsSection", "DetailsSection"],
    legacy: ["appdetailsplaysection_StatusAndStats", "appdetailsplaysection_GameStatsSection"],
  },
  detailCommunity: {
    anchors: ["CommunityFeed", "ActivityFeed"],
    keys: ["CommunityFeed", "ActivityFeed"],
    legacy: ["appdetailscommunityfeed_Container", "appdetailsactivity_Container"],
  },
  libraryRoot: {
    exports: ["gamepadLibraryClasses"],
    anchors: ["GamepadLibrary", "CollectionContents"],
    keys: ["GamepadLibrary"],
    legacy: ["gamepadlibrary_GamepadLibrary"],
  },
  libraryCover: {
    exports: ["libraryAssetImageClasses"],
    anchors: ["PortraitImage", "LandscapeImage"],
    keys: ["PortraitImage", "LandscapeImage", "Container"],
    legacy: [
      "libraryassetimage_Container",
      "libraryassetimage_PortraitImage",
      "libraryassetimage_LandscapeImage",
    ],
  },
  tabs: {
    exports: ["gamepadTabbedPageClasses", "tabsClasses"],
    anchors: ["GamepadTabbedPage", "TabRow"],
    keys: ["TabRow", "TabHeaderRowWrapper"],
    legacy: ["gamepadtabbedpage_TabRow", "gamepadtabbedpage_TabHeaderRowWrapper"],
  },
  selectedTab: {
    exports: ["gamepadTabbedPageClasses", "tabsClasses"],
    anchors: ["GamepadTabbedPage", "TabRow"],
    keys: ["Selected"],
    legacy: ["gamepadtabbedpage_Selected"],
  },
  // Verified host geometry, including the embedded and special-mode variants.
  qamHost: { keys: [] },
  qamEmbedded: { keys: [] },
  qamInGame: { keys: [] },
  qamKeyboard: { keys: [] },
  qam: {
    exports: ["quickAccessMenuClasses"],
    anchors: ["QuickAccessMenu", "Tabs", "TabGroupPanel"],
    keys: ["QuickAccessMenu"],
    legacy: ["quickaccessmenu_QuickAccessMenu"],
  },
  qamTitle: {
    exports: ["staticClasses", "quickAccessMenuClasses"],
    anchors: ["QuickAccessMenu", "TabGroupPanel", "Title"],
    keys: ["Title"],
    legacy: ["quickaccessmenu_Title"],
  },
  qamIconTab: {
    exports: ["quickAccessMenuClasses"],
    keys: ["Tab"],
    legacy: ["quickaccessmenu_Tab"],
  },
  qamTab: {
    exports: ["quickAccessMenuClasses"],
    anchors: ["QuickAccessMenu", "Tabs", "TabGroupPanel"],
    keys: ["Selected"],
    legacy: ["quickaccessmenu_Selected"],
  },
  qamSection: {
    exports: ["quickAccessControlsClasses"],
    anchors: ["PanelSection", "PanelSectionRow"],
    keys: ["PanelSection"],
    legacy: ["quickaccesscontrols_PanelSection"],
  },
  steamMenuRoot: { keys: ["MainNavMenuContainer"] },
  // Exact-build geometry: native width, collapsed width and VR variants differ.
  // No generic "Menu" fallback for layout changes on an unknown client.
  steamNavColumn: { keys: [] },
  steamNavHost: { keys: [] },
  steamNavFullHost: { keys: [] },
  steamNavOpen: { keys: [] },
  steamNavCollapsed: { keys: [] },
  steamNavVR: { keys: [] },
  steamNavRow: { keys: [] },
  steamNavLabel: { keys: [] },
  steamNavSeparator: { keys: [] },
  menuSelected: { keys: ["Active"], anchors: ["Menu", "MenuItem", "Active"] },
  menuIndicator: { keys: ["ActiveDot"], anchors: ["ItemOuter", "Item", "ActiveDot"] },
  sideMenuScrim: { keys: ["SideMenuScrim"] },
  sideMenuVisible: { keys: [] },
  sideMenuBlur: { keys: ["SideMenuBlur"] },
  sideMenuDim: { keys: ["SideMenuDim"] },
  steamMenu: {
    exports: ["mainMenuAppRunningClasses"],
    anchors: ["ItemOuter", "Item", "ActiveDot", "RunningAppIcon"],
    keys: ["Menu", "NavigationColumn", "AppColumnContent"],
    legacy: [
      "mainmenu_Menu",
      "mainmenuappunning_NavigationColumn",
      "mainmenuapprunning_Menu",
      "mainmenuapprunning_NavigationColumn",
      "mainmenuapprunning_AppColumnContent",
    ],
  },
  menuItem: {
    exports: ["mainMenuAppRunningClasses"],
    anchors: ["ItemOuter", "Item", "ActiveDot", "RunningAppIcon"],
    keys: ["Item", "NavigationMenuItem"],
    legacy: ["mainmenu_Item", "mainmenuapprunning_NavigationMenuItem"],
  },
  context: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "BasicContextMenuContainer", "contextMenuItem"],
    keys: ["contextMenu", "contextMenuContents", "BasicContextMenuContainer"],
    legacy: [
      "contextmenu_contextMenu",
      "gamepadcontextmenu_contextMenu",
      "gamepadcontextmenu_ContextMenuContents",
      "gamepadcontextmenu_BasicContextMenuContainer",
    ],
  },
  powerModalPosition: {
    exports: ["gamepadDialogClasses"],
    anchors: ["GamepadDialogContent", "ModalPosition"],
    keys: ["ModalPosition"],
    legacy: ["gamepaddialog_ModalPosition"],
  },
  contextModal: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "BasicContextMenuContainer", "contextMenuItem"],
    keys: ["BasicContextMenuModal"],
    legacy: ["gamepadcontextmenu_BasicContextMenuModal"],
  },
  contextHeader: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "BasicContextMenuHeader", "contextMenuItem"],
    keys: ["BasicContextMenuHeader"],
  },
  contextContainer: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "BasicContextMenuContainer", "contextMenuItem"],
    keys: ["BasicContextMenuContainer"],
  },
  contextContents: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "contextMenuContents", "contextMenuItem"],
    keys: ["contextMenuContents"],
  },
  contextSeparator: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "contextMenuItem", "ContextMenuSeparator"],
    keys: ["ContextMenuSeparator"],
    legacy: ["contextmenu_contextMenuSeparator", "gamepadcontextmenu_ContextMenuSeparator"],
  },
  contextFocus: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "contextMenuItem", "Focused"],
    keys: ["Focused", "active"],
  },
  contextTone: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "contextMenuItem", "Destructive"],
    keys: ["Destructive", "Positive", "Emphasis"],
  },
  contextItem: {
    exports: ["gamepadContextMenuClasses"],
    anchors: ["BasicContextMenuModal", "BasicContextMenuContainer", "contextMenuItem"],
    keys: ["contextMenuItem"],
    legacy: ["contextmenu_contextMenuItem", "gamepadcontextmenu_contextMenuItem"],
  },
  dialog: {
    exports: ["gamepadDialogClasses"],
    anchors: ["GamepadDialogContent", "FieldLabel"],
    keys: ["GamepadDialogContent"],
    legacy: ["gamepaddialog_GamepadDialogContent"],
    semantic: ["[role=dialog][aria-modal=true]"],
  },
  field: {
    exports: ["gamepadDialogClasses"],
    anchors: ["GamepadDialogContent", "FieldLabel"],
    keys: ["Field"],
    legacy: ["gamepaddialog_Field"],
  },
  button: {
    exports: ["gamepadDialogClasses"],
    anchors: ["GamepadDialogContent", "FieldLabel"],
    keys: ["Button"],
    legacy: ["gamepaddialog_Button"],
  },
  toggle: {
    exports: ["gamepadDialogClasses"],
    anchors: ["ToggleRail", "ToggleSwitch"],
    keys: ["ToggleRail"],
    legacy: ["gamepaddialog_ToggleRail"],
  },
  slider: {
    exports: ["gamepadSliderClasses"],
    anchors: ["SliderTrackDark", "SliderHandle"],
    keys: ["SliderHandle"],
    legacy: ["gamepadslider_SliderHandle"],
  },
  homeFocusRing: {
    exports: ["focusRingClasses"],
    anchors: ["FocusRingRoot", "FocusRing"],
    keys: ["FocusRing"],
    legacy: ["focusring_FocusRing"],
  },
  focus: {
    exports: ["focusRingClasses"],
    anchors: ["FocusRingRoot", "FocusRing"],
    keys: ["FocusRing"],
    legacy: ["focusring_FocusRing"],
  },
  settingsPagedRoot: {
    anchors: [
      "PagedSettingsDialog",
      "PagedSettingsDialog_PageListColumn",
      "PagedSettingsDialog_PageContent",
    ],
    keys: ["PagedSettingsDialog"],
    legacy: ["gamepadpagedsettings_PagedSettingsDialog"],
  },
  settingsColumns: {
    anchors: [
      "PagedSettingsDialog",
      "PagedSettingsDialog_PageListColumn",
      "PagedSettingsDialog_PageContent",
    ],
    keys: [
      "PagedSettingsDialog_PageListColumn",
      "PagedSettingDialog_ContentColumn",
      "PagedSettingsDialog_PageContent",
      "PagedSettingsDialog_PageList",
    ],
  },
  settingsNavItem: {
    anchors: ["PagedSettingsDialog", "PagedSettingsDialog_PageListItem"],
    keys: ["PagedSettingsDialog_PageListItem"],
  },
  settingsNavActive: {
    anchors: ["PagedSettingsDialog", "PagedSettingsDialog_PageListItem"],
    keys: ["Active"],
  },
  homeTabsPanel: { anchors: ["GamepadTabbedPage", "TabRow"], keys: ["GamepadTabbedPage"] },
  homeTabContents: {
    anchors: ["GamepadTabbedPage", "TabRow"],
    keys: ["TabContentsScroll", "TabContentsScrollContainer"],
  },
  homeTabsScrolled: {
    anchors: ["GamepadTabbedPage", "TabRow"],
    keys: ["HeaderBackgroundOnOuterScroll"],
  },
  homeTabsHeader: {
    anchors: ["GamepadTabbedPage", "TabRow"],
    keys: ["TabHeaderRowWrapper"],
  },
  settingsRoot: {
    anchors: ["SettingsPage", "SettingsContent"],
    keys: ["SettingsPage", "SettingsContent", "SettingsContainer"],
    legacy: [
      "gamepadsettings_SettingsPage",
      "settings_SettingsPage",
      "settings_SettingsContent",
      "gamepadsettings_SettingsContent",
      "gamepadpagedsettings_PagedSettingsDialog",
      "gamepadpagedsettings_PagedSettingsDialog_PageContent",
    ],
  },
  power: {
    anchors: ["PowerMenu", "PowerMenuItem"],
    keys: ["PowerMenu", "PowerMenuContent"],
    legacy: ["powermenu_PowerMenu", "powermenu_PowerMenuContent"],
  },
  keyboard: {
    anchors: ["Keyboard", "KeyboardRow"],
    keys: ["Keyboard", "KeyboardContainer", "KeyboardRoot"],
    legacy: [
      "virtualkeyboard_Keyboard",
      "virtualkeyboard_KeyboardContainer",
      "gamepadkeyboard_Keyboard",
      "keyboard_Keyboard",
      "virtualkeyboardcontainer_VirtualKeyboardContainer",
    ],
  },
  keyboardKey: {
    anchors: ["Keyboard", "KeyboardRow"],
    keys: ["Key", "KeyboardKey"],
    legacy: [
      "virtualkeyboard_Key",
      "gamepadkeyboard_Key",
      "keyboard_Key",
      "virtualkeyboard_KeyboardKey",
      "virtualkeyboard_KeyboardMetaKey",
      "virtualkeyboard_KeyboardExtendedKey",
    ],
  },
  toast: {
    exports: ["toastClasses"],
    anchors: ["StandardTemplateContainer", "StandardNotificationDescription"],
    keys: ["StandardTemplateContainer", "ShortTemplate", "PinnedTemplate"],
    legacy: [
      "notificationtoast_StandardTemplateContainer",
      "notificationtoast_ShortTemplate",
      "toast_StandardTemplateContainer",
      "shorttemplates_StandardTemplateContainer",
      "shorttemplates_ShortTemplate",
      "shorttemplates_StandardTemplate",
    ],
  },
  // Verified native toast animation frame and text roles; never guess these on unknown clients.
  toastFrame: { keys: [] },
  toastTitle: { keys: [] },
  toastBody: { keys: [] },
  toastHost: {
    anchors: ["ToastContainer", "ToastPosition"],
    keys: ["ToastContainer", "ToastPosition", "NotificationToastContainer"],
    legacy: [
      "notificationtoast_ToastContainer",
      "notificationtoast_ToastPosition",
      "notificationcontainer_ToastContainer",
      "notificationcontainer_NotificationToastContainer",
      "gamepadtoasts_GamepadToastPopup",
    ],
  },
  launch: {
    anchors: ["AppLaunch", "LaunchScreen"],
    keys: ["AppLaunch", "LaunchScreen", "LaunchContainer"],
    legacy: [
      "gamepadapplaunch_AppLaunch",
      "gamepadapplaunch_LaunchScreen",
      "gamepadapplaunch_LaunchContainer",
      "applaunch_AppLaunch",
      "applaunch_LaunchScreen",
      "applaunch_LaunchContainer",
      "applaunchingdetails_Container",
    ],
  },
  launchTop: {
    keys: ["ConfigurationHeader"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchLogo: {
    keys: ["Logo", "LogoContainer"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchBody: {
    keys: ["LaunchContent"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchControls: {
    keys: ["ControlOverviewContainer"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchDivider: {
    keys: ["Divider"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchText: {
    keys: ["LaunchStatusText"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchTitle: {
    keys: ["GameName"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchNotice: {
    keys: ["ResolutionNotice"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchSkip: {
    keys: ["SkipShaderCacheButton"],
    anchors: ["ConfigurationHeader", "ControlOverviewContainer", "LaunchStatus"],
  },
  launchStatus: {
    anchors: ["LaunchScreen", "LaunchStatus"],
    keys: ["LaunchStatus", "LaunchStatusContainer", "LaunchContent"],
    legacy: [
      "gamepadapplaunch_LaunchStatus",
      "gamepadapplaunch_LaunchContent",
      "applaunch_LaunchStatus",
      "applaunch_LaunchContent",
    ],
  },
  launchArt: {
    anchors: ["LaunchScreen", "LaunchStatus"],
    keys: ["Background", "BackgroundImage"],
    legacy: [
      "gamepadapplaunch_Background",
      "gamepadapplaunch_BackgroundImage",
      "applaunch_Background",
      "applaunch_BackgroundImage",
    ],
  },
  overlay: {
    exports: ["gamepadUIClasses"],
    anchors: ["BasicUiRoot"],
    keys: ["GamepadDialogOverlay"],
    legacy: ["gamepadui_GamepadDialogOverlay"],
  },
  launchStats: {
    exports: ["playSectionClasses"],
    anchors: ["PlayBar", "ControllerConfigButton"],
    keys: ["GameStatsSection"],
    legacy: ["appdetailsplaysection_GameStatsSection"],
  },
  homeFeed: {
    anchors: ["TabbedContent", "ScrollArea"],
    keys: ["TabbedContent"],
    legacy: ["gamepadhome_TabbedContent"],
  },
  browserShell: {
    exports: ["mainBrowserClasses"],
    anchors: ["MainBrowserContainer", "URLBar"],
    keys: ["URLBar"],
    legacy: ["mainbrowser_URLBar"],
  },
  achievement: {
    exports: ["achievementClasses", "achievementPageClasses"],
    anchors: ["AchievementListItemBase", "AchievementDescription"],
    keys: ["AchievementListItemBase", "ProgressBar"],
    legacy: ["achievement_AchievementListItemBase", "achievementpage_AchievementListItemBase"],
  },
  controller: {
    anchors: ["ControllerConfigurator", "PagedSettingsDialog"],
    keys: ["PagedSettingsDialog"],
    legacy: [
      "controllerconfiguratormapping_PagedSettingsDialog",
      "controllerconfigurator_Container",
    ],
  },
  friend: {
    anchors: ["FriendsList", "FriendsListContainer"],
    keys: ["FriendsListContainer"],
    legacy: ["friendslist_FriendsListContainer", "friendlist_FriendListContainer"],
  },
  downloads: {
    anchors: ["DownloadsPage", "DownloadItem"],
    keys: ["DownloadsPage", "DownloadItem"],
    legacy: ["downloads_DownloadsPage", "downloads_DownloadItem", "gamepaddownloads_DownloadsPage"],
  },
  searchRoot: { keys: ["SearchPage"] },
  search: {
    exports: ["searchBarClasses"],
    anchors: ["SearchBar", "SearchInput"],
    keys: ["SearchFieldBackground", "SearchBox", "SearchBar", "SearchInput"],
    legacy: ["searchbar_SearchBar", "searchbar_SearchInput"],
  },
} satisfies Record<string, RoleSpec>;

export type Role = keyof typeof ROLES;
export type RoleSelectors = Record<Role, { resolved: string[]; fallback: string[] }>;

const classToken = /^[a-zA-Z0-9_-]+$/;
function tokens(value: unknown): string[] {
  return typeof value === "string"
    ? value
        .trim()
        .split(/\s+/)
        .filter((token) => classToken.test(token))
    : [];
}

function cssClass(value: string): string {
  // Real class selectors are indexed by the style engine; [class~=] is not.
  // Tokens are already restricted to [A-Za-z0-9_-]; escape a leading digit
  // (or "-digit") so names such as "9abc-" remain valid CSS identifiers.
  if (value === "-") return ".\\-";
  return (
    "." + value.replace(/^(-?)(\d)/, (_, dash: string, digit: string) => dash + "\\3" + digit + " ")
  );
}

function legacySelector(prefix: string): string {
  return '[class*="' + prefix + '_"],[class~="' + prefix + '"]';
}

function isModule(value: unknown): value is ClassModule {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

/** Resolve current values by export name or module signature, not by hash. */
export function scanClassModules(registry: Registry): ClassModule[] {
  const relevant = new Set(Object.values(ROLES).flatMap((spec) => spec.keys));
  const matches = (value: unknown): boolean => {
    if (!isModule(value)) return false;
    try {
      const keys = Object.keys(value);
      return (
        keys.length > 1 &&
        keys.some((key) => relevant.has(key)) &&
        keys.every((key) => {
          const property = Object.getOwnPropertyDescriptor(value, key);
          return property && "value" in property && typeof property.value === "string";
        })
      );
    } catch {
      return false;
    }
  };
  for (const scan of [registry.createVarMapping, registry.createModuleMapping]) {
    if (typeof scan !== "function") continue;
    try {
      const values = [...scan(matches).values()].filter(isModule);
      if (values.length) return values;
    } catch {
      /* Old Decky versions expose a different module search API. */
    }
  }
  return [];
}

export function resolveRoles(
  registry: Registry,
  stamp = "",
  live: ClassModule[] = [],
): RoleSelectors {
  const modules = [
    ...(Array.isArray(registry.classMap) ? registry.classMap : []),
    ...(registry.classModuleMap instanceof Map ? registry.classModuleMap.values() : []),
    ...live,
  ].filter(isModule);
  const output = {} as RoleSelectors;
  const verified = isVerifiedStamp(stamp);
  // A class string often appears in several semantic roles. Cache only its
  // tokenization for this resolution pass, never the live module property.
  const parsed = new Map<string, string[]>();
  const readTokens = (value: unknown): string[] => {
    if (typeof value !== "string") return [];
    const prior = parsed.get(value);
    if (prior) return prior;
    const result = tokens(value);
    parsed.set(value, result);
    return result;
  };
  // Many semantic roles share an anchor signature. Index the first anchor
  // and reuse exact matches during this pass rather than walking every module
  // for each individual role. Read live values again on the next pass.
  const firstAnchors = new Map<string, ClassModule[]>();
  const anchorGroups = new Map<string, ClassModule[]>();
  const matchedModules = (anchors: string[]): ClassModule[] => {
    const signature = anchors.join("\0");
    const previous = anchorGroups.get(signature);
    if (previous) return previous;
    const first = anchors[0]!;
    let candidates = firstAnchors.get(first);
    if (!candidates) {
      candidates = modules.filter((module) => readTokens(module[first]).length > 0);
      firstAnchors.set(first, candidates);
    }
    const rest = anchors.slice(1);
    const matches = candidates.filter((module) =>
      rest.every((key) => readTokens(module[key]).length > 0),
    );
    anchorGroups.set(signature, matches);
    return matches;
  };
  for (const [role, raw] of Object.entries(ROLES) as [Role, RoleSpec][]) {
    const sources: ClassModule[] = [];
    for (const exportName of raw.exports ?? []) {
      const exported = registry[exportName];
      if (isModule(exported)) sources.push(exported);
    }
    if (raw.anchors?.length) sources.push(...matchedModules(raw.anchors));
    const resolved = [
      ...new Set(
        sources.flatMap((source) =>
          raw.keys.flatMap((key) => readTokens(source[key]).map(cssClass)),
        ),
      ),
    ];
    if (verified) {
      for (const token of verifiedClasses[role] ?? []) {
        const selector = cssClass(token);
        if (!resolved.includes(selector)) resolved.push(selector);
      }
    }
    // Legacy prefix selectors are unanchored [class*=] scans that Chromium must
    // test against every element on every restyle. On the exact verified build
    // the hashed tokens are authoritative, so keep them only where nothing resolved.
    const useLegacy = !(verified && resolved.length > 0);
    const fallback = [
      ...(useLegacy ? (raw.legacy ?? []).map(legacySelector) : []),
      ...(raw.semantic ?? []),
    ];
    output[role] = { resolved, fallback };
  }
  return output;
}

export function roleSelector(selectors: RoleSelectors, role: Role): string {
  return [...selectors[role].resolved, ...selectors[role].fallback].join(",");
}

export function findRole(root: ParentNode, selectors: RoleSelectors, role: Role): Element[] {
  const selector = roleSelector(selectors, role);
  if (!selector) return [];
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch {
    return [];
  }
}

/** Locate the native home feed sections without relying on English labels. */
export function detectFeedSections(
  root: ParentNode,
  selectors: RoleSelectors,
): Record<"friends" | "activity" | "news" | "recommended", Element[]> {
  return {
    friends: findRole(root, selectors, "friends"),
    activity: findRole(root, selectors, "activity"),
    news: findRole(root, selectors, "news"),
    recommended: findRole(root, selectors, "recommended"),
  };
}
