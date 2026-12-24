(function (window) {
  'use strict';

  /** The most destinations Google's service takes in one request. It refuses a longer one unsent. */
  const MAX_DESTINATIONS = 25;

  /** What the list and the map need of each route. */
  const ROUTE_FIELDS = ['condition', 'distanceMeters', 'localizedValues'];

  /** The service's status for each reason the Routes API refuses a request. */
  const STATUSES = {
    INVALID_ARGUMENT: 'INVALID_REQUEST',
    PERMISSION_DENIED: 'REQUEST_DENIED',
    RESOURCE_EXHAUSTED: 'OVER_QUERY_LIMIT',
  };

  /**
   * Gives a route the shape of the service's elements.
   * @param {google.maps.routes.RouteMatrixItem} [route] missing if the answer broke off
   * @returns {{status: string, distance: ({text: string, value: number}|undefined)}}
   */
  const toLegacyElement = (route) => {
    if (!route || route.condition !== 'ROUTE_EXISTS' || !route.localizedValues) {
      return { status: 'ZERO_RESULTS' };
    }
    return {
      status: 'OK',
      distance: { text: route.localizedValues.distance, value: route.distanceMeters },
    };
  };

  /**
   * Distances from the Routes API that stand in for `google.maps.DistanceMatrixService`: the same
   * request, statuses and answer, with the same texts.
   */
  class DistanceMatrixService {
    /**
     * @param {Object} request one origin, the destinations, `travelMode` and `unitSystem`; its
     *   avoidances are not used
     * @param {Function} callback gets the answer, or null, and the status
     */
    getDistanceMatrix({ origins, destinations, travelMode, unitSystem }, callback) {
      if (destinations.length > MAX_DESTINATIONS) {
        callback(null, 'MAX_DIMENSIONS_EXCEEDED');
        return;
      }
      // One destination at (0, 0), a coupon without an address, makes the service refuse them all.
      if (destinations.some(({ lat, lng }) => !lat && !lng)) {
        callback(null, 'INVALID_REQUEST');
        return;
      }
      google.maps.importLibrary('routes')
        .then(({ RouteMatrix }) => RouteMatrix.computeRouteMatrix({
          origins,
          destinations,
          travelMode,
          units: unitSystem,
          fields: ROUTE_FIELDS,
        }))
        .then(({ matrix }) => {
          const routes = matrix.rows[0].items;
          return destinations.map((destination, index) => toLegacyElement(routes[index]));
        })
        .then((elements) => callback({ rows: [{ elements }] }, 'OK'), (error) => {
          console.error(error);
          window.bfGoogleMaps.checkGoogleMapsKey(error);
          callback(null, STATUSES[error.code] || 'UNKNOWN_ERROR');
        });
    }
  }

  window.bfGoogleMaps = Object.assign(window.bfGoogleMaps || {}, { DistanceMatrixService });
})(window);
