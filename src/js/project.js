/*
 * project.js — save / load a project as a local .json file. Loading validates every field against a whitelist
 * schema (types, ranges, enums); unknown fields are ignored and nothing is ever evaluated.
 * Original code for this project (MIT License, see LICENSE).
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;
  const APP = 'pintar-por-numeros';
  const MAX_JSON = 80 * 1024 * 1024;

  function err(k) { const e = new Error(k); e.i18n = k; return e; }

  function validateValue(spec, v) {
    switch (spec.t) {
      case 'num': return U.isNum(v) && v >= spec.min && v <= spec.max ? v : undefined;
      case 'int': return Number.isInteger(v) && v >= spec.min && v <= spec.max ? v : undefined;
      case 'bool': return typeof v === 'boolean' ? v : undefined;
      case 'enum': return spec.v.includes(v) ? v : undefined;
      case 'color': return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined;
      case 'pts': // hand-drawn frame outline: null or 3..400 points normalised to 0..1
        if (v === null) return null;
        return PPN.frames.validPoints(v) ? v.map((q) => [q[0], q[1]]) : undefined;
      default: return undefined;
    }
  }

  function serialize(settings, schema, customPalette, imageDataUrl, mixPaints, pencils) {
    const s = {};
    for (const k of Object.keys(schema)) if (settings[k] !== undefined) s[k] = settings[k];
    return JSON.stringify({ app: APP, version: 1, savedAt: new Date().toISOString(), settings: s,
      customPalette: (customPalette || []).slice(0, PPN.palette.MAX_COLORS), mixPaints: mixPaints || null, pencils: pencils || null, image: imageDataUrl || null }, null, 1);
  }

  /** Returns { settings, customPalette, mixPaints, pencils, image } with only valid values. */
  function parse(text, schema) {
    if (typeof text !== 'string' || text.length > MAX_JSON) throw err('err.projectTooBig');
    let data;
    try { data = JSON.parse(text); } catch (e) { throw err('err.projectFormat'); }
    if (!data || typeof data !== 'object' || data.app !== APP || data.version !== 1) throw err('err.projectFormat');
    const settings = {};
    const rejected = [];
    if (data.settings && typeof data.settings === 'object') {
      for (const k of Object.keys(schema)) {
        if (!(k in data.settings)) continue;
        const v = validateValue(schema[k], data.settings[k]);
        if (v === undefined) rejected.push(k); else settings[k] = v;
      }
    }
    // projects saved before the 'split' option keep the areas as they were
    if (schema.split && settings.split === undefined) settings.split = !!(data.settings && data.settings.areas === 'split');
    const customPalette = [];
    if (Array.isArray(data.customPalette)) {
      for (const c of data.customPalette.slice(0, PPN.palette.MAX_COLORS)) {
        if (c && typeof c === 'object' && typeof c.hex === 'string' && U.parseHex(c.hex)) customPalette.push({ hex: U.hex(U.parseHex(c.hex)), name: typeof c.name === 'string' ? c.name.replace(/[\u0000-\u001f<>]/g, '').slice(0, 40) : '' });
      }
    }
    let image = null;
    if (typeof data.image === 'string') {
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data.image)) throw err('err.projectImage');
      image = data.image;
    }
    // base paints for the mixing guide: whitelisted ids or sanitised names, valid colours (null when absent or invalid)
    const mixPaints = data.mixPaints == null ? null : PPN.mixing.validatePaints(data.mixPaints);
    if (data.mixPaints != null && !mixPaints) rejected.push('mixPaints');
    const pencils = data.pencils == null ? null : PPN.pencils.validate(data.pencils);
    if (data.pencils != null && !pencils) rejected.push('pencils');
    if (settings.pencils === undefined) settings.pencils = false; // projects saved before the option
    return { settings, customPalette, mixPaints, pencils, image, rejected };
  }

  PPN.project = { serialize, parse };
})(window.PPN = window.PPN || {});
