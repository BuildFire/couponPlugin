(function (window, document) {
  'use strict';

  /** Place fields read after a pick, the ones the plugin reads from Google's Autocomplete. */
  const PLACE_FIELDS = ['formattedAddress', 'location'];

  /** Suggestions are asked for once the text has stayed the same this long, in milliseconds. */
  const TYPING_PAUSE = 100;

  /** How long suggestions are kept for a text that comes back, in milliseconds. */
  const ANSWER_LIFETIME = 5 * 60 * 1000;

  const IMAGES = 'https://maps.gstatic.com/mapfiles/api-3/images';

  const KEYS = {
    TAB: 9,
    LINE_FEED: 10,
    ENTER: 13,
    ESCAPE: 27,
    LEFT: 37,
    UP: 38,
    RIGHT: 39,
    DOWN: 40,
  };

  const ENTER_KEYS = [KEYS.ENTER, KEYS.LINE_FEED];

  /**
   * Gives a place the shape the plugin reads from `Autocomplete.getPlace()`.
   * @param {google.maps.places.Place} place
   * @returns {{formatted_address: string, geometry: (Object|undefined)}}
   */
  const toLegacyPlace = (place) => ({
    formatted_address: place.formattedAddress,
    geometry: place.location ? { location: place.location } : undefined,
  });

  /**
   * Writes a suggestion's text into an element and wraps the parts matching the typed text in
   * `.pac-matched`. Offsets count Unicode characters.
   * @param {HTMLElement} element
   * @param {google.maps.places.FormattableText} formattable
   */
  const appendMatchedText = (element, formattable) => {
    const chars = Array.from(formattable.text || '');
    const ranges = (formattable.matches || []).slice()
      .sort((a, b) => (a.startOffset || 0) - (b.startOffset || 0));
    let at = 0;
    ranges.forEach((range) => {
      const start = range.startOffset || 0;
      const end = Math.min(range.endOffset || 0, chars.length);
      if (start < at || end <= start) return;
      if (start > at) element.appendChild(document.createTextNode(chars.slice(at, start).join('')));
      const matched = document.createElement('span');
      matched.className = 'pac-matched';
      matched.textContent = chars.slice(start, end).join('');
      element.appendChild(matched);
      at = end;
    });
    if (at < chars.length) element.appendChild(document.createTextNode(chars.slice(at).join('')));
  };

  /** @returns {boolean} whether the browser filled the field in by itself */
  const isAutofilled = (input) => {
    try {
      return input.matches(':autofill');
    } catch (error) {
      return false;
    }
  };

  /** Fields to mark if Google refuses the key. */
  const fields = new Set();
  let watchingKey = false;
  let keyRefused = false;

  /** Marks a field the way Google marks its own, in the words Google has just put on the map. */
  const markRefused = (input) => {
    const title = document.querySelector('.gm-err-title');
    input.disabled = true;
    input.placeholder = title ? title.innerText : 'Oops! Something went wrong.';
    input.className += ' gm-err-autocomplete';
    input.style.backgroundImage = `url("${IMAGES}/icon_error.png")`;
  };

  /**
   * Google calls `gm_authFailure` when it refuses the key. The page has its own handler for that,
   * so this stays in front of it, even if the page sets it again.
   */
  const watchKey = () => {
    if (watchingKey) return;
    watchingKey = true;
    let pageHandler = window.gm_authFailure;
    Object.defineProperty(window, 'gm_authFailure', {
      configurable: true,
      get: () => {
        const handler = pageHandler;
        return () => {
          keyRefused = true;
          fields.forEach(markRefused);
          fields.clear();
          if (handler) handler();
        };
      },
      set: (handler) => { pageHandler = handler; },
    });
  };

  /**
   * Address suggestions on Places API (New) that stand in for `google.maps.places.Autocomplete`:
   * the same event and place, Google's dropdown markup and classes, and the same keyboard and
   * mouse. The list is a `.pac-container` created at attach and appended to `document.body`.
   * The field needs its own placeholder. A page that shows the field again makes a new one for it,
   * and as with Google's, the lists of the earlier ones stay on the page.
   */
  class PlacesAutocomplete {
    /**
     * @param {HTMLInputElement} input the page's own address field
     * @param {{types: (Array<string>|undefined)}} [options] the types of places to suggest, as for
     *   Autocomplete; without them, places of every type
     */
    constructor(input, options) {
      this.input = input;
      this.types = options && options.types;
      this.place = undefined;
      this.predictions = [];
      // The highlighted suggestion and the one under the pointer.
      this.selected = -1;
      this.hovered = -1;
      // The text the list is for. The arrows show a suggestion's text over it in the field.
      this.typed = input.value;
      // The field's text at the last input or focus, and the text of the last pick.
      this.seen = input.value;
      this.picked = '';
      // Whether the list may show: it does once it has suggestions.
      this.visible = false;
      this.requests = 0;
      // Once Google has refused the key, its own Autocomplete leaves a new field as it is.
      if (keyRefused) return;
      this.startSession();

      fields.add(input);
      watchKey();

      const { getSearchLanguage, injectPacStyles } = window.bfGoogleMaps;
      const hdpi = window.devicePixelRatio > 1;
      injectPacStyles(getSearchLanguage().rtl);
      input.classList.add('pac-target-input');
      this.container = document.createElement('div');
      this.container.className = hdpi ? 'pac-container pac-logo hdpi' : 'pac-container pac-logo';
      this.container.style.display = 'none';
      document.body.appendChild(this.container);
      // Loaded ahead, so that the first list has its icons.
      ['powered-by-google-on-white3', 'autocomplete-icons'].forEach((name) => {
        new Image().src = `${IMAGES}/${name}${hdpi ? '_hdpi' : ''}.png`;
      });
      input.setAttribute('autocomplete', 'off');

      input.addEventListener('focus', () => this.onFocus());
      input.addEventListener('blur', () => this.onBlur());
      input.addEventListener('keydown', (event) => this.onKeyDown(event));
      input.addEventListener('input', () => this.onInput());
      this.container.addEventListener('mouseout', () => { this.hovered = -1; });
      window.addEventListener('resize', () => this.position());
    }

    /**
     * @param {string} eventName `place_changed`
     * @param {Function} handler
     * @returns {google.maps.MapsEventListener}
     */
    addListener(eventName, handler) {
      return google.maps.event.addListener(this, eventName, handler);
    }

    /** @returns {Object|undefined} the last place, in Autocomplete's shape */
    getPlace() {
      return this.place;
    }

    /**
     * Starts a typing session. Google bills its suggestions and the pick that ends it together, by
     * their token.
     */
    startSession() {
      this.session = {
        token: new google.maps.places.AutocompleteSessionToken(),
        answers: new Map(),
      };
    }

    /** Asks for suggestions for a text the user hasn't picked, such as the saved address. */
    onFocus() {
      const { value } = this.input;
      if (value === this.picked) return;
      this.seen = value;
      this.setTyped(value);
      this.show();
    }

    onInput() {
      const { value } = this.input;
      if (value !== this.seen) this.setTyped(value);
      this.seen = value;
      this.show();
    }

    /**
     * Leaving the field picks the suggestion under the pointer, or else the highlighted one. That
     * is how a click picks: it takes the focus from the field.
     */
    onBlur() {
      this.finish(this.hovered >= 0 ? this.hovered : this.selected);
    }

    /** Arrows move through the list and back to the typed text, Enter and Tab pick, Escape closes. */
    onKeyDown(event) {
      const { input, predictions, selected } = this;
      switch (event.keyCode) {
        case KEYS.LEFT:
          break;
        case KEYS.UP:
        case KEYS.DOWN:
          if (event.keyCode === KEYS.DOWN) this.select(selected + 1);
          else this.select(selected < 0 ? predictions.length - 1 : selected - 1);
          event.preventDefault();
          event.stopPropagation();
          break;
        case KEYS.RIGHT:
          // At the end of the text it accepts what the field shows, and asks for suggestions for it.
          if (input.selectionEnd >= input.value.length - 1) {
            this.setTyped(input.value);
            this.show();
          }
          break;
        case KEYS.ESCAPE:
          if (this.visible) this.finish(-1, event.keyCode);
          break;
        case KEYS.TAB:
        case KEYS.LINE_FEED:
        case KEYS.ENTER:
          if (this.visible) this.finish(selected, event.keyCode);
          break;
        default:
          this.show();
      }
    }

    /** Takes a text as typed, and asks for its suggestions if it stays for a moment. */
    setTyped(text) {
      this.typed = text;
      this.autofilled = isAutofilled(this.input);
      clearTimeout(this.typingTimer);
      this.typingTimer = setTimeout(() => this.suggest(), TYPING_PAUSE);
    }

    /**
     * Replaces the list with suggestions for the typed text. Only the latest request counts, and
     * one that fails leaves the list as it is.
     */
    suggest() {
      const { typed } = this;
      if (this.autofilled || (typed && typed === this.picked)) return;
      this.requests += 1;
      const request = this.requests;
      const trimmed = typed.trim();
      if (!trimmed) {
        this.setPredictions([]);
        return;
      }
      // A space at the end tells that the last word is complete.
      this.fetchPredictions(/\s$/.test(typed) ? `${trimmed} ` : trimmed)
        .then((predictions) => {
          if (request === this.requests) this.setPredictions(predictions);
        })
        .catch((error) => {
          console.error(error);
          window.bfGoogleMaps.checkGoogleMapsKey(error);
        });
    }

    /**
     * Asks Google for places matching a text, once per text in a session.
     * @param {string} text
     * @returns {Promise<Array<google.maps.places.PlacePrediction>>}
     */
    fetchPredictions(text) {
      const { token, answers } = this.session;
      const kept = answers.get(text);
      if (kept && Date.now() - kept.time < ANSWER_LIFETIME) return kept.answer;
      const answer = google.maps.places.AutocompleteSuggestion
        .fetchAutocompleteSuggestions({
          input: text,
          sessionToken: token,
          includedPrimaryTypes: this.types,
        })
        .then(({ suggestions }) => suggestions.map((item) => item.placePrediction).filter(Boolean));
      answers.set(text, { answer, time: Date.now() });
      answer.catch(() => answers.delete(text));
      return answer;
    }

    setPredictions(predictions) {
      this.predictions = predictions;
      this.selected = -1;
      this.hovered = -1;
      this.container.textContent = '';
      predictions.forEach((prediction, index) => {
        this.container.appendChild(this.renderItem(prediction, index));
      });
      this.updateDisplay();
    }

    /** @returns {HTMLElement} a `.pac-item` as Google renders it: icon, main text, secondary text */
    renderItem(prediction, index) {
      const item = document.createElement('div');
      item.className = 'pac-item';
      const icon = document.createElement('span');
      icon.className = 'pac-icon pac-icon-marker';
      const query = document.createElement('span');
      query.className = 'pac-item-query';
      appendMatchedText(query, prediction.mainText || prediction.text);
      const secondary = document.createElement('span');
      secondary.textContent = prediction.mainText && prediction.secondaryText ? prediction.secondaryText.text : '';
      item.appendChild(icon);
      item.appendChild(query);
      item.appendChild(secondary);
      item.addEventListener('mouseover', () => { this.hovered = index; });
      return item;
    }

    /** Highlights a suggestion and shows its text in the field; past the list, the typed text. */
    select(index) {
      this.clearHighlight();
      const item = this.container.children[index];
      if (item) {
        item.classList.add('pac-item-selected');
        this.input.value = this.predictions[index].text.text;
        this.selected = index;
        this.show();
      } else {
        this.input.value = this.typed;
      }
    }

    clearHighlight() {
      const item = this.container.children[this.selected];
      if (item) item.classList.remove('pac-item-selected');
      this.selected = -1;
    }

    /**
     * Picks a suggestion, or brings the typed text back, or gives it as a place on Enter; then
     * closes the list.
     * @param {number} index the suggestion to pick, -1 for none
     * @param {number} [keyCode] the key pressed, none when the field loses focus
     */
    finish(index, keyCode) {
      this.clearHighlight();
      if (index >= 0) this.pick(index);
      else if (keyCode && this.input.value !== this.typed) this.input.value = this.typed;
      else if (ENTER_KEYS.includes(keyCode)) this.publish({ name: this.typed });
      this.hovered = -1;
      this.visible = false;
      this.updateDisplay();
    }

    /**
     * Picks a suggestion: fills the field, empties the list and fetches the place, which only
     * counts if the text hasn't changed since. A place that can't be fetched has only a name.
     */
    pick(index) {
      const prediction = this.predictions[index];
      const { text } = prediction.text;
      this.input.value = text;
      this.picked = text;
      this.setTyped(text);
      this.setPredictions([]);
      // The place's first fetchFields carries the session token and ends the session.
      this.startSession();
      prediction.toPlace().fetchFields({ fields: PLACE_FIELDS })
        .then(({ place }) => toLegacyPlace(place))
        .catch((error) => {
          console.error(error);
          return { name: text };
        })
        .then((place) => {
          if (this.typed === text) this.publish(place);
        });
    }

    publish(place) {
      this.place = place;
      google.maps.event.trigger(this, 'place_changed');
    }

    /** Lets the list show under the field. */
    show() {
      this.visible = true;
      this.position();
      this.updateDisplay();
    }

    updateDisplay() {
      this.container.style.display = this.visible && this.predictions.length ? '' : 'none';
    }

    /** Places the list under the field, as wide as the field inside its borders, on whole pixels. */
    position() {
      const { input, container } = this;
      const { body, documentElement } = document;
      const scrollLeft = window.pageXOffset || body.scrollLeft || documentElement.scrollLeft;
      const scrollTop = window.pageYOffset || body.scrollTop || documentElement.scrollTop;
      const rect = input.getBoundingClientRect();
      const style = window.getComputedStyle(input);
      const borders = (parseFloat(style.borderLeftWidth) || 0)
        + (parseFloat(style.borderRightWidth) || 0);
      container.style.width = `${Math.round(input.offsetWidth - borders)}px`;
      container.style.position = 'absolute';
      container.style.left = `${Math.round(rect.left + scrollLeft)}px`;
      container.style.top = `${Math.round(rect.top + input.offsetHeight + scrollTop)}px`;
    }
  }

  window.bfGoogleMaps = Object.assign(window.bfGoogleMaps || {}, { PlacesAutocomplete });
})(window, document);
