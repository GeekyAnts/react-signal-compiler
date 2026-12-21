/**
 * @react-signal-compiler/dom: host binding backend (SPEC §8.1, §8.3).
 *
 * `setProp` and `setStyle` copy React DOM 19's own rules (setProp and
 * setValueForStyle in react-dom-client) so a binding writes exactly what React
 * would have written for the same value. `isBindableProp` is the allowlist the
 * compiler consults: anything React handles with side effects, per-tag
 * special cases or internal tracking is excluded (SPEC §7.3) and deopts.
 *
 * Parity is checked by test/parity.test.tsx, which renders every case through
 * React and through these functions and compares the DOM.
 */

// ---------------------------------------------------------------------------
// Tables copied from react-dom 19.3 (react-dom-client.development.js)

const KNOWN_ATTRIBUTES = new Set(['dir', 'role', 'viewBox', 'width', 'height']);

const BOOLEANISH_STRING = new Set([
  'contentEditable',
  'spellCheck',
  'draggable',
  'autoReverse',
  'externalResourcesRequired',
  'focusable',
  'preserveAlpha',
]);

const BOOLEAN = new Set([
  'inert',
  'allowFullScreen',
  'async',
  'autoPlay',
  'controls',
  'credentialless',
  'default',
  'defer',
  'disabled',
  'disablePictureInPicture',
  'disableRemotePlayback',
  'formNoValidate',
  'hidden',
  'loop',
  'noModule',
  'noValidate',
  'open',
  'playsInline',
  'readOnly',
  'required',
  'reversed',
  'scoped',
  'seamless',
  'itemScope',
]);

const OVERLOADED_BOOLEAN = new Set(['capture', 'download']);
const POSITIVE_NUMERIC = new Set(['cols', 'rows', 'size', 'span']);
const NUMERIC = new Set(['rowSpan', 'start']);

const ALIASES = new Map<string, string>([
  ['acceptCharset', 'accept-charset'],
  ['htmlFor', 'for'],
  ['httpEquiv', 'http-equiv'],
  ['crossOrigin', 'crossorigin'],
  ['accentHeight', 'accent-height'],
  ['alignmentBaseline', 'alignment-baseline'],
  ['arabicForm', 'arabic-form'],
  ['baselineShift', 'baseline-shift'],
  ['capHeight', 'cap-height'],
  ['clipPath', 'clip-path'],
  ['clipRule', 'clip-rule'],
  ['colorInterpolation', 'color-interpolation'],
  ['colorInterpolationFilters', 'color-interpolation-filters'],
  ['colorProfile', 'color-profile'],
  ['colorRendering', 'color-rendering'],
  ['dominantBaseline', 'dominant-baseline'],
  ['enableBackground', 'enable-background'],
  ['fillOpacity', 'fill-opacity'],
  ['fillRule', 'fill-rule'],
  ['floodColor', 'flood-color'],
  ['floodOpacity', 'flood-opacity'],
  ['fontFamily', 'font-family'],
  ['fontSize', 'font-size'],
  ['fontSizeAdjust', 'font-size-adjust'],
  ['fontStretch', 'font-stretch'],
  ['fontStyle', 'font-style'],
  ['fontVariant', 'font-variant'],
  ['fontWeight', 'font-weight'],
  ['glyphName', 'glyph-name'],
  ['glyphOrientationHorizontal', 'glyph-orientation-horizontal'],
  ['glyphOrientationVertical', 'glyph-orientation-vertical'],
  ['horizAdvX', 'horiz-adv-x'],
  ['horizOriginX', 'horiz-origin-x'],
  ['imageRendering', 'image-rendering'],
  ['letterSpacing', 'letter-spacing'],
  ['lightingColor', 'lighting-color'],
  ['markerEnd', 'marker-end'],
  ['markerMid', 'marker-mid'],
  ['markerStart', 'marker-start'],
  ['maskType', 'mask-type'],
  ['overlinePosition', 'overline-position'],
  ['overlineThickness', 'overline-thickness'],
  ['paintOrder', 'paint-order'],
  ['panose-1', 'panose-1'],
  ['pointerEvents', 'pointer-events'],
  ['renderingIntent', 'rendering-intent'],
  ['shapeRendering', 'shape-rendering'],
  ['stopColor', 'stop-color'],
  ['stopOpacity', 'stop-opacity'],
  ['strikethroughPosition', 'strikethrough-position'],
  ['strikethroughThickness', 'strikethrough-thickness'],
  ['strokeDasharray', 'stroke-dasharray'],
  ['strokeDashoffset', 'stroke-dashoffset'],
  ['strokeLinecap', 'stroke-linecap'],
  ['strokeLinejoin', 'stroke-linejoin'],
  ['strokeMiterlimit', 'stroke-miterlimit'],
  ['strokeOpacity', 'stroke-opacity'],
  ['strokeWidth', 'stroke-width'],
  ['textAnchor', 'text-anchor'],
  ['textDecoration', 'text-decoration'],
  ['textRendering', 'text-rendering'],
  ['transformOrigin', 'transform-origin'],
  ['underlinePosition', 'underline-position'],
  ['underlineThickness', 'underline-thickness'],
  ['unicodeBidi', 'unicode-bidi'],
  ['unicodeRange', 'unicode-range'],
  ['unitsPerEm', 'units-per-em'],
  ['vAlphabetic', 'v-alphabetic'],
  ['vHanging', 'v-hanging'],
  ['vIdeographic', 'v-ideographic'],
  ['vMathematical', 'v-mathematical'],
  ['vectorEffect', 'vector-effect'],
  ['vertAdvY', 'vert-adv-y'],
  ['vertOriginX', 'vert-origin-x'],
  ['vertOriginY', 'vert-origin-y'],
  ['wordSpacing', 'word-spacing'],
  ['writingMode', 'writing-mode'],
  ['xmlnsXlink', 'xmlns:xlink'],
  ['xHeight', 'x-height'],
]);

const UNITLESS_NUMBERS = new Set(
  (
    'animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth ' +
    'boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive ' +
    'flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart ' +
    'gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight ' +
    'opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity ' +
    'stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth ' +
    'MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp ' +
    'msAnimationIterationCount msFlex msZoom msFlexGrow msFlexNegative msFlexOrder ' +
    'msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan ' +
    'WebkitAnimationIterationCount WebkitBoxFlex WebKitBoxFlexGroup WebkitBoxOrdinalGroup ' +
    'WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive ' +
    'WebkitFlexShrink WebkitLineClamp'
  ).split(' '),
);

const IS_JAVASCRIPT_PROTOCOL =
  // eslint-disable-next-line no-control-regex
  /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;

const BLOCKED_JAVASCRIPT_URL =
  "javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')";

const ATTRIBUTE_NAME_START =
  ':A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD';
const VALID_ATTRIBUTE_NAME = new RegExp(
  '^[' + ATTRIBUTE_NAME_START + '][' + ATTRIBUTE_NAME_START + '\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$',
);

// ---------------------------------------------------------------------------
// What may be bound (SPEC §7.3)

/** Props never bound on any element: React handles them with side effects or internal state. */
const EXCLUDED_PROPS = new Set([
  'children',
  'style', // bound per property through setStyle instead
  'key',
  'ref',
  'dangerouslySetInnerHTML',
  'innerHTML',
  'innerText',
  'textContent',
  'suppressContentEditableWarning',
  'suppressHydrationWarning',
  'value',
  'defaultValue',
  'checked',
  'defaultChecked',
  'selected',
  'autoFocus',
  'action',
  'formAction',
  'multiple',
  'muted',
  'is',
  'popover',
]);

/**
 * Props React's per-tag code owns (updateInput). value, defaultValue,
 * checked, multiple and selected, which select/textarea/option also own,
 * are excluded everywhere above.
 */
const EXCLUDED_BY_TAG: Record<string, Set<string>> = {
  input: new Set(['type', 'name']),
};

/** Tags whose children React treats specially, so text bindings inside them deopt. */
export const TEXT_EXCLUDED_TAGS = new Set(['textarea', 'option', 'title', 'style', 'script', 'noscript', 'template']);

export function isCustomElementTag(tag: string): boolean {
  return tag.includes('-');
}

/**
 * Can a binding own `name` on a `<tag>` element? True only where `setProp`
 * reproduces React exactly and React keeps no hidden state for the prop.
 */
export function isBindableProp(tag: string, name: string): boolean {
  if (isCustomElementTag(tag)) return false;
  if (EXCLUDED_PROPS.has(name)) return false;
  if (EXCLUDED_BY_TAG[tag]?.has(name)) return false;
  if (name.length > 2 && (name[0] === 'o' || name[0] === 'O') && (name[1] === 'n' || name[1] === 'N')) {
    return false; // event handlers
  }
  if (name.startsWith('xlink') || (name.startsWith('xml') && name !== 'xmlnsXlink')) return false;
  return VALID_ATTRIBUTE_NAME.test(ALIASES.get(name) ?? name);
}

// ---------------------------------------------------------------------------
// Writers

function isRemovable(value: unknown): boolean {
  return value == null || typeof value === 'function' || typeof value === 'symbol';
}

function setKnownAttribute(el: Element, name: string, value: unknown): void {
  if (isRemovable(value) || typeof value === 'boolean') el.removeAttribute(name);
  else el.setAttribute(name, value as string);
}

function setGenericAttribute(el: Element, name: string, value: unknown): void {
  if (isRemovable(value)) {
    el.removeAttribute(name);
    return;
  }
  if (typeof value === 'boolean') {
    const prefix = name.toLowerCase().slice(0, 5);
    if (prefix !== 'data-' && prefix !== 'aria-') {
      el.removeAttribute(name);
      return;
    }
  }
  el.setAttribute(name, value as string);
}

function sanitizeURL(url: unknown): string {
  return IS_JAVASCRIPT_PROTOCOL.test('' + url) ? BLOCKED_JAVASCRIPT_URL : (url as string);
}

/**
 * Write one prop the way React DOM's setProp would for a fresh value.
 * Callers must only pass props for which `isBindableProp` is true.
 */
export function setProp(el: Element, name: string, value: unknown): void {
  const tag = el.localName;
  switch (name) {
    case 'className':
      setKnownAttribute(el, 'class', value);
      return;
    case 'tabIndex':
      setKnownAttribute(el, 'tabindex', value);
      return;
    case 'data':
      if (tag !== 'object') {
        setKnownAttribute(el, 'data', value);
        return;
      }
    // falls through: <object data> is a URL
    case 'src':
    case 'href':
      if (value === '' && !(tag === 'a' && name === 'href')) {
        el.removeAttribute(name);
        return;
      }
      if (isRemovable(value) || typeof value === 'boolean') {
        el.removeAttribute(name);
        return;
      }
      el.setAttribute(name, sanitizeURL(value));
      return;
  }
  if (KNOWN_ATTRIBUTES.has(name)) {
    setKnownAttribute(el, name, value);
  } else if (BOOLEANISH_STRING.has(name)) {
    if (isRemovable(value)) el.removeAttribute(name);
    else el.setAttribute(name, value as string);
  } else if (BOOLEAN.has(name)) {
    if (value && typeof value !== 'function' && typeof value !== 'symbol') el.setAttribute(name, '');
    else el.removeAttribute(name);
  } else if (OVERLOADED_BOOLEAN.has(name)) {
    if (value === true) el.setAttribute(name, '');
    else if (value !== false && !isRemovable(value)) el.setAttribute(name, value as string);
    else el.removeAttribute(name);
  } else if (POSITIVE_NUMERIC.has(name)) {
    if (!isRemovable(value) && !isNaN(value as number) && (value as number) >= 1) {
      el.setAttribute(name, value as string);
    } else {
      el.removeAttribute(name);
    }
  } else if (NUMERIC.has(name)) {
    if (isRemovable(value) || isNaN(value as number)) el.removeAttribute(name);
    else el.setAttribute(name, value as string);
  } else {
    setGenericAttribute(el, ALIASES.get(name) ?? name, value);
  }
}

/** Write one style property the way React DOM's setValueForStyle would. */
export function setStyle(el: HTMLElement | SVGElement, name: string, value: unknown): void {
  const style = el.style as CSSStyleDeclaration & Record<string, unknown>;
  const isCustomProperty = name.indexOf('--') === 0;
  if (value == null || typeof value === 'boolean' || value === '') {
    if (isCustomProperty) style.setProperty(name, '');
    else if (name === 'float') style.cssFloat = '';
    else style[name] = '';
  } else if (isCustomProperty) {
    style.setProperty(name, value as string);
  } else if (typeof value !== 'number' || value === 0 || UNITLESS_NUMBERS.has(name)) {
    if (name === 'float') style.cssFloat = value as string;
    else style[name] = ('' + value).trim();
  } else {
    style[name] = value + 'px';
  }
}
