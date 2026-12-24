(function (window) {
  'use strict';

  /** Safari puts Urdu in `Aran`, the Arabic script's Nastaliq style, where Chrome says `Arab`. */
  const RTL_SCRIPTS = ['Adlm', 'Arab', 'Aran', 'Hebr', 'Nkoo', 'Rohg', 'Syrc', 'Thaa'];

  /**
   * The side the suggestion list reads from. Google's Autocomplete goes by the user's language, and
   * the plugin doesn't tell Maps one, so that is the first one the browser asks for.
   * @returns {{rtl: boolean}} whether the list reads from the right
   */
  const getSearchLanguage = () => {
    try {
      // maximize() adds the script a language implies.
      const { script } = new Intl.Locale(navigator.language).maximize();
      return { rtl: RTL_SCRIPTS.includes(script) };
    } catch (error) {
      // A code that isn't a language, or a browser without Intl.Locale.
      return { rtl: false };
    }
  };

  window.bfGoogleMaps = Object.assign(window.bfGoogleMaps || {}, { getSearchLanguage });
})(window);
