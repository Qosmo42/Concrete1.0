# plain NixOS (or Mobile NixOS) with plasma-mobile: ukb replaces maliit as
# KWin's input method, with three layouts on the space bar.
{...}: {
  services.desktopManager.plasma6.enable = true;

  programs.ukb = {
    enable = true;
    # kwinInputMethod defaults to true when plasma6 is enabled
    layouts = [
      {
        file = "latn_qwerty_us.xml";
        xkb = "us";
        tag = "EN";
      }
      {
        file = "cyrl_jcuken_uk.xml";
        xkb = "ua";
        tag = "UA";
      }
      {
        file = "cyrl_jcuken_ru.xml";
        xkb = "ru";
        tag = "RU";
      }
    ];
  };
}
