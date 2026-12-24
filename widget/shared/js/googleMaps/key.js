(function (window) {
  'use strict';

  const MAPS_PATHS = {
    NEW: 'new',
    LEGACY: 'legacy',
    NONE: 'none',
  };

  /** Codes of a refused request, as numbers or by name: an unknown key, or one that isn't allowed. */
  const REFUSED_CODES = [3, 'INVALID_ARGUMENT', 7, 'PERMISSION_DENIED'];

  /**
   * Which Google Maps key the plugin uses for every Google request, and where the address
   * suggestions and the distances come from. Only `googleMapKeyV2` decides:
   * - it has a value: use it, with Places API (New) and the Routes API;
   * - it is absent (never saved; null counts as absent): use `googleMapKey`, with Google's
   *   Autocomplete and DistanceMatrixService;
   * - it is empty (saved, then cleared): no key, as for an app without one; Google's two stay.
   * @param {Object} [apiKeys] `context.apiKeys`
   * @returns {{key: (string|undefined), path: string}} the key to use and a `MAPS_PATHS`
   */
  const chooseGoogleMapsKey = (apiKeys) => {
    const keys = apiKeys || {};
    const newKey = keys.googleMapKeyV2;
    if (newKey === undefined || newKey === null) {
      return { key: keys.googleMapKey, path: MAPS_PATHS.LEGACY };
    }
    if (newKey) return { key: newKey, path: MAPS_PATHS.NEW };
    return { key: undefined, path: MAPS_PATHS.NONE };
  };

  let pageChoice = null;

  /**
   * Reads the keys once and keeps the choice for the life of the page, so the Maps loader, the
   * address field, the coordinates check, the distances and the missing-key hint always agree.
   * @returns {{key: (string|undefined), path: string}}
   */
  const getGoogleMapsKey = () => {
    if (!pageChoice) pageChoice = chooseGoogleMapsKey(buildfire.getContext().apiKeys);
    return pageChoice;
  };

  let keyChecked = false;

  /**
   * A refused request to a new API doesn't lead to `gm_authFailure`. An empty Geocoder request
   * makes Google check the key and call it. That request always fails, and Google bills only
   * successful ones. A key that works, but not for that API, passes the check.
   * @param {Error} error the refused request's error
   */
  const checkGoogleMapsKey = (error) => {
    if (keyChecked || !REFUSED_CODES.includes(error.code)) return;
    keyChecked = true;
    // It returns nothing once Google has refused the key.
    const check = new google.maps.Geocoder().geocode({});
    if (check) check.catch(() => {});
  };

  window.bfGoogleMaps = Object.assign(window.bfGoogleMaps || {}, {
    MAPS_PATHS,
    chooseGoogleMapsKey,
    getGoogleMapsKey,
    checkGoogleMapsKey,
  });
})(window);
