(function (window, document) {
  'use strict';

  /**
   * Google's own styles for the suggestion list (`.pac-*`), and for a field whose key it refused.
   * Maps adds them only for its legacy widgets, so the new address search adds this copy.
   */
  const PAC_CSS = [
    '.pac-container { background-color: #fff; z-index: 1000; border-radius: 2px; border-top: 1px solid #d9d9d9; font-family: Arial, sans-serif; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3); box-sizing: border-box; overflow: hidden; position: absolute !important; }',
    '.pac-logo::after { content: ""; padding: 1px 1px 1px 0; height: 18px; box-sizing: border-box; text-align: right; display: block; background-image: url("https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png"); background-position: 100% center; background-repeat: no-repeat; background-size: 120px 14px; }',
    '.hdpi.pac-logo::after { background-image: url("https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3_hdpi.png"); }',
    '.pac-item { cursor: default; padding: 0 4px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; line-height: 30px; text-align: left; border-top: 1px solid #e6e6e6; font-size: 11px; color: #515151; }',
    '.pac-item:hover { background-color: #fafafa; }',
    '.pac-item-selected, .pac-item-selected:hover { background-color: #ebf2fe; }',
    '.pac-matched { font-weight: 700; }',
    '.pac-item-query { font-size: 13px; padding-right: 3px; color: #000; }',
    '.pac-icon { width: 15px; height: 20px; margin-right: 7px; margin-top: 6px; display: inline-block; vertical-align: top; background-image: url("https://maps.gstatic.com/mapfiles/api-3/images/autocomplete-icons.png"); background-size: 34px auto; }',
    '.hdpi .pac-icon { background-image: url("https://maps.gstatic.com/mapfiles/api-3/images/autocomplete-icons_hdpi.png"); }',
    '.pac-icon-search { background-position: -1px -1px; }',
    '.pac-item-selected .pac-icon-search { background-position: -18px -1px; }',
    '.pac-icon-marker { background-position: -1px -161px; }',
    '.pac-item-selected .pac-icon-marker { background-position: -18px -161px; }',
    '.pac-placeholder { color: gray; }',
    '.gm-err-autocomplete { padding-left: 20px; background-repeat: no-repeat; background-size: 15px 15px; }',
  ].join('\n');

  /** Google's rules for right-to-left languages: the same ones, with left and right swapped. */
  const mirror = (css) => css.replace(/\b(left|right)\b/g, (side) => (side === 'left' ? 'right' : 'left'));

  let styleElement = null;

  /**
   * Adds the styles to the page, once, before the page's own styles so those still win.
   * @param {boolean} rtl whether the list reads from the right
   */
  const injectPacStyles = (rtl) => {
    if (styleElement) return;
    styleElement = document.createElement('style');
    styleElement.textContent = rtl ? mirror(PAC_CSS) : PAC_CSS;
    document.head.insertBefore(styleElement, document.head.firstChild);
  };

  window.bfGoogleMaps = Object.assign(window.bfGoogleMaps || {}, { injectPacStyles });
})(window, document);
